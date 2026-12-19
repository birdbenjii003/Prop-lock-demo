'use strict';
const assert=require('node:assert/strict');
const {createResearch}=require('./ncaab-research.cjs');
const {loadCache,latestEligible}=require('./ncaab-current-cache-research.cjs');
const {buildOpponentIndex}=require('./ncaab-opponent-context.cjs');
const fields={'Points':['points'],'Rebounds':['rebounds'],'Assists':['assists'],'Three Pointers Made':['threes'],'Steals':['steals'],'Blocks':['blocks'],'Turnovers':['turnovers'],'Points + Rebounds + Assists':['points','rebounds','assists'],'Points + Rebounds':['points','rebounds'],'Points + Assists':['points','assists'],'Rebounds + Assists':['rebounds','assists']};
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
const close=(actual,expected)=>{if(expected===null)assert.equal(actual,null);else assert.ok(Number.isFinite(actual)&&Math.abs(actual-expected)<=1e-8*Math.max(1,Math.abs(expected)),`Expected ${expected}, got ${actual}`);};
function checkSample(s,rows,read,line){
 assert.equal(s.games,rows.length);
 const v=rows.map(read).sort((a,b)=>a-b),n=v.length;
 if(n<5){for(const k of ['average','median','minutes','perMinute','standardDeviation','lineComparison'])assert.equal(s[k],null);return;}
 const m=avg(v),total=sum(rows,'minutes'),above=v.filter(x=>x>line).length,below=v.filter(x=>x<line).length,push=n-above-below;
 close(s.average,m);close(s.median,(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2);close(s.minutes,total/n);close(s.perMinute,v.reduce((a,b)=>a+b,0)/total);close(s.standardDeviation,Math.sqrt(avg(v.map(x=>(x-m)**2))));
 for(const [k,x] of Object.entries({above,below,push,aboveFrequency:above/n,belowFrequency:below/n,pushFrequency:push/n,meanMargin:m-line}))close(s.lineComparison[k],x);
}
function checkReport(q,prior,target,stat,line,index,customMinutes){
 const read=r=>fields[stat].reduce((s,k)=>s+r[k],0),c=[];for(let i=prior.length-1;i>=0&&prior[i].team===target.team;i--)c.unshift(prior[i]);
 const d=q.deepDive,s=q.scenarios,t=q.traitMatch,u=t.upgradedEvidence;
 assert.equal(q.projection_enabled,false);assert.equal(q.overProbability,null);assert.equal(q.underProbability,null);assert.equal(q.adjustedRange,null);
 assert.equal(q.evidenceDependence.independentMethods,false);assert.equal(q.evidenceDependence.combinedScore,null);
 for(const x of [d,s,t]){assert.equal(x.productionEnabled,false);assert.equal(x.predictiveRange,null);assert.equal(x.overProbability,null);assert.equal(x.underProbability,null);}
 assert.equal(d.historicalTeam,target.team);assert.equal(d.teamBoundaryDetected,c.length!==prior.length);
 for(const [x,r] of [[d.all,prior],[d.currentTeam,c],[d.recent5,c.slice(-5)],[d.recent10,c.slice(-10)],[d.previous5,c.slice(-10,-5)],[d.headToHead,c.filter(r=>r.opponent===target.opponent)],[d.venue.home,c.filter(r=>r.venueSide==='home')],[d.venue.away,c.filter(r=>r.venueSide==='away')]])checkSample(x,r,read,line);
 const m=avg(c.slice(-5).map(r=>r.minutes));checkSample(d.comparableWorkload,c.filter(r=>Math.abs(r.minutes-m)<=m*.2),read,line);
 const last=c.slice(-10),rate=last.reduce((a,r)=>a+read(r),0)/sum(last,'minutes'),mins=last.map(r=>r.minutes);
 assert.equal(s.references.length,4);[Math.min(...mins),avg(mins),Math.max(...mins),customMinutes].forEach((v,i)=>{close(s.references[i].minutes,v);close(s.references[i].estimate,v*rate);assert.equal(s.references[i].kind,'CONDITIONAL');});
 close(s.range.low,Math.min(...s.references.map(r=>r.estimate)));close(s.range.high,Math.max(...s.references.map(r=>r.estimate)));assert.equal(s.adjustment,null);
 const script=s.historicalGameScript;
 checkSample(script.overtime.regulation,c.filter(r=>r.gamePeriods===2),read,line);checkSample(script.overtime.overtime,c.filter(r=>Number.isInteger(r.gamePeriods)&&r.gamePeriods>2&&r.gamePeriods<=12),read,line);
 const margins=c.filter(r=>Number.isInteger(r.finalMargin)&&r.finalMargin!==0&&Math.abs(r.finalMargin)<=300);
 checkSample(script.margin.close,margins.filter(r=>Math.abs(r.finalMargin)<=5),read,line);checkSample(script.margin.lopsided,margins.filter(r=>Math.abs(r.finalMargin)>=15),read,line);
 const shot=d.usage.shootingVolume.currentTeam,complete=c.every(r=>r.shooting!==undefined);
 if(complete&&c.length>=5){const total=c.reduce((a,r)=>a+r.shooting.fgAttempts,0);close(shot.attempts.fieldGoals,total/c.length);close(shot.per40.fieldGoals,total*40/sum(c,'minutes'));}else assert.equal(shot.attempts,null);
 assert.equal(d.usage.verifiedRole,false);assert.equal(d.usage.shootingVolume.teamUsageRate,null);
 const opponentGames=(index.get(target.opponent)??[]).filter(g=>g.date<target.date),o=t.opponentGameContext,paired=opponentGames.filter(g=>g.sourceAllowed?.[stat]&&g.sourceProduced?.[stat]);
 assert.equal(o.all.games,opponentGames.length);assert.equal(o.sourceTeamContext.all.games,paired.length);
 for(const [context,games,keys] of [[o.all,opponentGames,['allowed','produced']],[o.sourceTeamContext.all,paired,['sourceAllowed','sourceProduced']]])for(let i=0;i<2;i++){const v=games.map(g=>typeof g[keys[i]][stat]==='number'?g[keys[i]][stat]:g[keys[i]][stat].value),actual=context[['allowed','produced'][i]];if(v.length<5)assert.equal(actual,null);else{close(actual.average,avg(v));close(actual.min,Math.min(...v));close(actual.max,Math.max(...v));}}
 const peer=t.peerSample,style=u.stylePeers;for(const p of [peer,style]){const ready=p.appearances>=15&&p.players>=5&&p.games>=5;assert.equal(p.average!==null,ready);assert.equal(p.meanDelta!==null,ready);}
 assert.ok(style.appearances<=peer.appearances);assert.equal(style.appearances,u.styleFunnel.matched);assert.ok(u.styleFunnel.matched<=u.styleFunnel.compared&&u.styleFunnel.compared<=peer.appearances);
 const f=t.peerFunnel;assert.ok(f.traitMatched<=f.workloadEligible&&f.workloadEligible<=f.featuresEligible&&f.featuresEligible<=f.baselineEligible&&f.baselineEligible<=f.opponentAppearances);assert.equal(f.traitMatched,peer.appearances);
 assert.equal(t.automaticAdjustment,null);assert.equal(u.automaticAdjustment,null);assert.equal(u.reliability.combinedScore,null);assert.equal(u.reliability.independentCalibration,false);assert.equal(u.appearanceTiming.verifiedTeamRest,false);
 const gaps={oneDay:[],twoDays:[],threePlusDays:[]};for(let i=1;i<c.length;i++){const g=(Date.parse(c[i].date)-Date.parse(c[i-1].date))/86400000;if(g>0)gaps[g===1?'oneDay':g===2?'twoDays':'threePlusDays'].push(c[i]);}
 for(const [k,v] of Object.entries(gaps))checkSample(u.appearanceTiming.byPreviousAppearanceGap[k],v,read,line);
 const a=u.playerArchetype;if(a.status==='OBSERVED_STYLE_PROFILE'){const attempts=last.reduce((x,r)=>x+r.shooting.fgAttempts,0),threes=last.reduce((x,r)=>x+r.shooting.threeAttempts,0);close(a.shotMix.threeShare,threes/attempts);close(a.per40.fieldGoalAttempts,40*attempts/sum(last,'minutes'));}else assert.equal(a.shotMix,null);
 const rel=u.relativeOpponent,pairs=[];for(const g of opponentGames){if(!Number.isFinite(g.sourceAllowed?.[stat]?.value))continue;const past=(index.get(g.opponent)??[]).filter(x=>x.date<g.date&&Number.isFinite(x.sourceProduced?.[stat]?.value)).slice(-10);if(past.length>=5)pairs.push({team:g.opponent,allowed:g.sourceAllowed[stat].value,prior:avg(past.map(x=>x.sourceProduced[stat].value))});}
 assert.equal(rel.pairedGames,pairs.length);assert.equal(rel.distinctTeams,new Set(pairs.map(x=>x.team)).size);if(pairs.length>=5&&rel.distinctTeams>=3){close(rel.averageAllowed,avg(pairs.map(x=>x.allowed)));close(rel.averagePriorProduction,avg(pairs.map(x=>x.prior)));close(rel.meanDelta,avg(pairs.map(x=>x.allowed-x.prior)));}else assert.equal(rel.meanDelta,null);
 assert.equal(q.references.filter(r=>r.method==='Trait Match').length,peer.average===null?0:1);
 for(const r of q.references)assert.equal(r.relation,r.value>line?'ABOVE':r.value<line?'BELOW':'EQUAL');
 return {peerReady:peer.average!==null,styleReady:style.average!==null,sourceReady:paired.length>=5,relativeReady:rel.meanDelta!==null};
}
function audit(rows,teamEvidence){
 const targets=latestEligible(rows),engine=createResearch(rows,{teamEvidence}),index=buildOpponentIndex(rows,teamEvidence),counts={reports:0,peerReady:0,styleReady:0,sourceReady:0,relativeReady:0,cutoffReplays:0};assert.ok(targets.length>0);
 const selected=[targets[0],targets[Math.floor(targets.length/2)],targets.at(-1)],replays=new Map(selected.map(({target})=>[target.playerKey,createResearch(rows.filter(r=>r.date<target.date),{teamEvidence})]));
 for(const {target,prior} of targets)for(const stat of Object.keys(fields)){
  const read=r=>fields[stat].reduce((s,k)=>s+r[k],0),line=Math.floor(avg(prior.map(read)))+.5,customMinutes=25,input={playerKey:target.playerKey,stat,line,asOf:target.date,opponent:target.opponent,customMinutes};
  try{const q=engine.run(input),result=checkReport(q,prior,target,stat,line,index,customMinutes);counts.reports++;for(const [k,v] of Object.entries(result))counts[k]+=Number(v);if(replays.has(target.playerKey)){assert.deepEqual(q,replays.get(target.playerKey).run(input));counts.cutoffReplays++;}}
  catch(e){throw new Error(`Research arithmetic failure ${target.playerKey} ${target.date} ${stat}: ${e.message}`,{cause:e});}
 }
 return {players:targets.length,...counts,statCategories:Object.keys(fields).length};
}
async function main(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),season=Number(today.slice(0,4))+(Number(today.slice(5,7))>=8?1:0);
 const c=loadCache({season}),{batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),p=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(p.report.status,'BOUNDED_HISTORY_READY');assert.equal(p.report.requests,0);
 console.log('NCAAB_RESEARCH_INTEGRITY_AUDIT',JSON.stringify({status:'RESEARCH_CALCULATIONS_VALIDATED',current:{games:c.games.length,...audit(c.rows,c.teamEvidence)},prior:{games:p.report.completed,...audit(p.rows,p.teamEvidence)},requests:0,predictionsEnabled:false,calibrationPerformed:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={audit,checkSample,checkReport};
