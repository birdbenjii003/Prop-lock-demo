'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {advancedUsage}=require('./nhl-deep-dive-advanced-usage.cjs');
function audit(rows){
 const groups=new Map(),results={};
 for(const r of rows){const k=r.playerKey+':'+r.role;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const [role,stats] of Object.entries(fields))for(const stat of stats)results[role+':'+stat]={players:0,ready:0,withheld:0,roleBoundaries:0,trendReady:0,opponentReady:0,powerPlayReady:0,workloadBandsReady:0};
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId)));
  const target=a.at(-1),prior=a.filter(r=>r.date<target.date),last=prior.at(-1);
  if(!last)continue;
  let start=prior.length-1;while(start>0&&['team','position','goalieRole','role'].every(k=>prior[start-1][k]===last[k]))start--;
  const own=prior.slice(start);
  for(const stat of fields[target.role]){
   const opts={stat,opponent:target.opp,line:1.5},q=advancedUsage(prior,opts),b=results[target.role+':'+stat];
   assert.notEqual(q.status,'HISTORY_CONFLICT');
   assert.equal(q.productionEnabled,false);assert.equal(q.projection,null);assert.equal(q.independentEvidence,false);
   assert.equal(q.current.games,own.length);assert.equal(q.roleBoundaryDetected,start>0);
   assert.equal(q.recent.games,Math.min(5,own.length));assert.equal(q.previous.games,Math.min(5,Math.max(0,own.length-5)));
   assert.equal(q.opponent.games,own.filter(r=>String(r.opp)===String(target.opp)).length);
   assert.equal(q.opponent.games+q.otherOpponents.games,own.length);
   const check=(s,rs)=>{
    assert.equal(s.games,rs.length);
    if(s.games<5){for(const k of ['averageMinutes','medianMinutes','minimumMinutes','maximumMinutes','minutesStdDev','productionAverage','productionPer60','lineComparison'])assert.equal(s[k],null);}
    else{
     const sec=rs.reduce((n,r)=>n+r.seconds,0),v=rs.reduce((n,r)=>n+r.stats[stat],0);
     assert.ok(Math.abs(s.averageMinutes-sec/60/rs.length)<1e-10);
     assert.ok(Math.abs(s.productionPer60-v*3600/sec)<1e-10);
     assert.ok(Math.abs(s.productionAverage-v/rs.length)<1e-10);
     assert.ok(s.minimumMinutes<=s.medianMinutes&&s.medianMinutes<=s.maximumMinutes);
     assert.equal(s.lineComparison.above,rs.filter(r=>r.stats[stat]>opts.line).length);
     assert.equal(s.lineComparison.below,rs.filter(r=>r.stats[stat]<opts.line).length);
     assert.equal(s.lineComparison.push,rs.filter(r=>r.stats[stat]===opts.line).length);
    }
    const pp=rs.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
    assert.equal(s.powerPlay.games,pp.length);
    if(target.role!=='SKATER'||pp.length<5||pp.length/rs.length<.8)assert.equal(s.powerPlay.averageMinutes,null);
    else assert.ok(Math.abs(s.powerPlay.averageMinutes-pp.reduce((n,r)=>n+r.powerPlaySeconds,0)/60/pp.length)<1e-10);
   };
   check(q.current,own);check(q.recent,own.slice(-5));check(q.previous,own.slice(-10,-5));check(q.opponent,own.filter(r=>String(r.opp)===String(target.opp)));check(q.otherOpponents,own.filter(r=>String(r.opp)!==String(target.opp)));
   if(q.recent.averageMinutes!==null){
    const c=q.recent.averageMinutes;
    const tests={LOW:r=>r.seconds/60<c*.8,COMPARABLE:r=>r.seconds/60>=c*.8&&r.seconds/60<=c*1.2,HIGH:r=>r.seconds/60>c*1.2};
    assert.equal(q.workloadBands.length,3);assert.equal(q.workloadBands.reduce((n,x)=>n+x.games,0),own.length);
    for(const band of q.workloadBands)check(band,own.filter(tests[band.id]));
   }else assert.deepEqual(q.workloadBands,[]);
   for(const [x,y,z] of [[q.recent,q.previous,q.trend],[q.opponent,q.otherOpponents,q.opponentContrast]]){
    if(x.games<5||y.games<5)assert.equal(z,null);
    else for(const [k,f] of [['minutesDelta','averageMinutes'],['productionDelta','productionAverage'],['per60Delta','productionPer60']])assert.ok(Math.abs(z[k]-(x[f]-y[f]))<1e-10);
   }
   assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
   b.players++;b.ready+=Number(q.status==='DESCRIPTIVE_USAGE_READY');b.withheld+=Number(q.status!=='DESCRIPTIVE_USAGE_READY');b.roleBoundaries+=Number(q.roleBoundaryDetected);b.trendReady+=Number(q.trend!==null);b.opponentReady+=Number(q.opponentContrast!==null);b.powerPlayReady+=Number(q.current.powerPlay.averageMinutes!==null);b.workloadBandsReady+=q.workloadBands.filter(s=>s.status==='OBSERVED').length;
  }
 }
 assert.equal(Object.keys(results).length,11);
 assert.ok(Object.values(results).every(b=>b.players>0&&b.ready>0&&b.withheld>0&&b.ready+b.withheld===b.players));
 return {status:'ADVANCED_USAGE_INTEGRITY_AUDIT',results,productionEnabled:false,calibrated:false,limitations:['One historical cutoff per player-role.','Synthetic line 1.5, not a verified market.','Descriptive coverage and arithmetic audit, not independent predictive validation.']};
}
module.exports={audit};
