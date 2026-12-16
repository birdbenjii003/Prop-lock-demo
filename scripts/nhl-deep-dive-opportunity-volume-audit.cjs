'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {opportunityVolume}=require('./nhl-deep-dive-opportunity-volume.cjs');
const near=(a,b)=>{assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9,'Arithmetic mismatch: '+a+' vs '+b);};
function audit(rows){
 const groups=new Map(),results={};
 for(const r of rows){const k=r.playerKey+':'+r.role;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const [role,stats] of Object.entries(fields))for(const stat of stats)results[role+':'+stat]={players:0,ready:0,withheld:0,conversionReady:0,trendReady:0,opponentReady:0,qualityWithheld:0,workloadBandsReady:0};
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId)));
  const target=a.at(-1),prior=a.filter(r=>r.date<target.date),last=prior.at(-1);if(!last)continue;
  let start=prior.length-1;while(start>0&&['team','position','goalieRole','role'].every(k=>prior[start-1][k]===last[k]))start--;
  const own=prior.slice(start),skater=target.role==='SKATER',shot=skater?'shots':'shotsAgainst',conv=skater?'goals':'saves',minShots=skater?20:50;
  for(const stat of fields[target.role]){
   const line=1.5,q=opportunityVolume(prior,{stat,line,opponent:target.opp}),b=results[target.role+':'+stat];
   assert.notEqual(q.status,'HISTORY_CONFLICT');
   assert.equal(q.roleBoundaryDetected,start>0);
   assert.equal(q.opportunityType,shot);assert.equal(q.conversionType,conv);
   assert.equal(q.productionEnabled,false);assert.equal(q.projection,null);assert.equal(q.independentEvidence,false);
   assert.deepEqual(q.quality,{status:'UNAVAILABLE',verified:false,expectedGoals:null,shotDanger:null,shotLocation:null});
   function check(s,rs){
    const n=rs.length,ready=n>=5,total=rs.reduce((v,r)=>v+r.stats[shot],0),success=rs.reduce((v,r)=>v+r.stats[conv],0),sec=rs.reduce((v,r)=>v+r.seconds,0);
    assert.equal(s.games,n);assert.equal(s.status,ready?'OBSERVED':'INSUFFICIENT_SAMPLE');
    const v=rs.map(r=>r.stats[shot]).sort((x,y)=>x-y);
    if(!ready){for(const k of ['opportunities','averageOpportunities','medianOpportunities','opportunityStdDev','zeroOpportunityGames','opportunitiesPer60','averageMinutes','conversions','targetProductionAverage','lineComparison'])assert.equal(s[k],null);}
    else{
     assert.equal(s.opportunities,total);assert.equal(s.conversions,success);near(s.averageOpportunities,total/n);
     near(s.medianOpportunities,(v[Math.floor((n-1)/2)]+v[Math.ceil((n-1)/2)])/2);
     near(s.opportunityStdDev,Math.sqrt(v.reduce((sum,x)=>sum+(x-total/n)**2,0)/n));
     assert.equal(s.zeroOpportunityGames,v.filter(x=>x===0).length);
     near(s.opportunitiesPer60,total*3600/sec);near(s.averageMinutes,sec/60/n);
     near(s.targetProductionAverage,rs.reduce((z,r)=>z+r.stats[stat],0)/n);
     assert.deepEqual(s.lineComparison,{above:rs.filter(r=>r.stats[stat]>line).length,below:rs.filter(r=>r.stats[stat]<line).length,push:rs.filter(r=>r.stats[stat]===line).length});
    }
    const conversionReady=ready&&total>=minShots;
    assert.equal(s.conversionStatus,conversionReady?'OBSERVED':'INSUFFICIENT_EVIDENCE');
    if(conversionReady)near(s.conversionRate,success/total);else assert.equal(s.conversionRate,null);
    const pp=skater?rs.filter(r=>Number.isSafeInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds):[];
    assert.equal(s.powerPlay.games,pp.length);assert.equal(s.powerPlay.coverage,n?pp.length/n:null);
    if(pp.length>=5&&pp.length/n>=.8)near(s.powerPlay.averageMinutes,pp.reduce((z,r)=>z+r.powerPlaySeconds,0)/60/pp.length);else assert.equal(s.powerPlay.averageMinutes,null);
   }
   check(q.current,own);check(q.recent,own.slice(-5));check(q.previous,own.slice(-10,-5));
   check(q.opponent,own.filter(r=>String(r.opp)===String(target.opp)));check(q.otherOpponents,own.filter(r=>String(r.opp)!==String(target.opp)));
   for(const [x,y,z] of [[q.recent,q.previous,q.trend],[q.opponent,q.otherOpponents,q.opponentContrast]]){
    if(x.games<5||y.games<5){assert.equal(z,null);continue;}
    near(z.opportunityDelta,x.averageOpportunities-y.averageOpportunities);near(z.minutesDelta,x.averageMinutes-y.averageMinutes);near(z.opportunitiesPer60Delta,x.opportunitiesPer60-y.opportunitiesPer60);
    near(z.workloadContribution,(x.averageMinutes-y.averageMinutes)*(x.opportunitiesPer60+y.opportunitiesPer60)/120);
    near(z.rateContribution,(x.opportunitiesPer60-y.opportunitiesPer60)*(x.averageMinutes+y.averageMinutes)/120);
    near(z.workloadContribution+z.rateContribution,z.opportunityDelta);
    if(x.conversionRate===null||y.conversionRate===null)assert.equal(z.conversionRateDelta,null);else near(z.conversionRateDelta,x.conversionRate-y.conversionRate);
   }
   if(q.recent.averageMinutes===null)assert.deepEqual(q.workloadBands,[]);
   else{
    const c=q.recent.averageMinutes,tests={LOW:r=>r.seconds/60<c*.8,COMPARABLE:r=>r.seconds/60>=c*.8&&r.seconds/60<=c*1.2,HIGH:r=>r.seconds/60>c*1.2};
    assert.equal(q.workloadBands.length,3);assert.equal(q.workloadBands.reduce((z,r)=>z+r.games,0),own.length);
    for(const band of q.workloadBands)check(band,own.filter(tests[band.id]));
   }
   assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
   b.players++;b.ready+=Number(q.status==='DESCRIPTIVE_OPPORTUNITY_READY');b.withheld+=Number(q.status!=='DESCRIPTIVE_OPPORTUNITY_READY');b.conversionReady+=Number(q.current.conversionRate!==null);b.trendReady+=Number(q.trend!==null);b.opponentReady+=Number(q.opponentContrast!==null);b.qualityWithheld++;b.workloadBandsReady+=q.workloadBands.filter(s=>s.status==='OBSERVED').length;
  }
 }
 assert.equal(Object.keys(results).length,11);
 assert.ok(Object.values(results).every(b=>b.players>0&&b.ready>0&&b.withheld>0&&b.ready+b.withheld===b.players&&b.qualityWithheld===b.players&&b.conversionReady<=b.ready));
 return {status:'OPPORTUNITY_VOLUME_INTEGRITY_AUDIT',results,productionEnabled:false,calibrated:false,limitations:['Historical cutoff per player-role; synthetic prop line.','Shot volume and conversion only; actual shot quality unavailable.','Arithmetic validation, not independent prediction testing.']};
}
module.exports={audit};
