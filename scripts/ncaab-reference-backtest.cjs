'use strict';
const assert=require('node:assert/strict');
const {createResearch}=require('./ncaab-research.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
function score(items){
 if(!items.length)return {n:0,mae:null,bias:null,rmse:null};
 const errors=items.map(({estimate,actual})=>estimate-actual);assert.ok(errors.every(Number.isFinite));
 return {n:errors.length,mae:errors.reduce((s,v)=>s+Math.abs(v),0)/errors.length,bias:errors.reduce((s,v)=>s+v,0)/errors.length,rmse:Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/errors.length)};
}
function backtest(rows,contexts=[]){
 const grouped=new Map(),targets=new Map();
 for(const r of rows){const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 for(const a of grouped.values()){a.sort(order);const target=a.at(-1);targets.set(target.playerKey+'|'+target.gameId,target);}
 for(const c of contexts)for(const r of rows)if(r.gameId===c.gameId&&r.team===c.team&&r.opponent===c.opponent&&r.date===c.date)targets.set(r.playerKey+'|'+r.gameId,r);
 const engine=createResearch(rows),results={},excluded={noPrior:0,teamChange:0,insufficient:0};let evaluated=0;
 for(const target of [...targets.values()].sort((a,b)=>order(a,b)||a.playerKey.localeCompare(b.playerKey))){
  const prior=grouped.get(target.playerKey).filter(r=>r.date<target.date);
  if(!prior.length){excluded.noPrior++;continue;}
  if(prior.at(-1).team!==target.team){excluded.teamChange++;continue;}
  let start=prior.length-1;while(start>0&&prior[start-1].team===target.team)start--;
  if(prior.length-start<5){excluded.insufficient++;continue;}evaluated++;
  for(const [stat,read] of Object.entries(NBA_STATS)){
   const center=prior.reduce((sum,r)=>sum+read(r),0)/prior.length,line=Math.floor(center)+.5;
   const q=engine.run({playerKey:target.playerKey,stat,line,asOf:target.date,opponent:target.opponent});
   const d=q.deepDive,s=q.scenarios,t=q.traitMatch;assert.ok(d&&s&&t);assert.equal(q.projection_enabled,false);
   assert.equal(d.currentTeam.games,prior.length-start);
   const baseline=d.currentTeam.average,recent=d.recent5.average,scenario=s.references.find(x=>x.label==='Observed average minutes')?.estimate;
   assert.ok([baseline,recent,scenario].every(Number.isFinite));
   const actual=read(target);assert.ok(Number.isFinite(actual));
   const b=results[stat]??={baseline:[],recent:[],scenario:[],rangeN:0,rangeInside:0,matched:[],games:new Set(),players:new Set(),matchedGames:new Set(),matchedPlayers:new Set(),syntheticLine:{above:0,below:0,push:0}};
   b.games.add(target.gameId);b.players.add(target.playerKey);b.baseline.push({estimate:baseline,actual});b.recent.push({estimate:recent,actual});b.scenario.push({estimate:scenario,actual});
   b.syntheticLine[actual>line?'above':actual<line?'below':'push']++;
   if(d.observedRange){b.rangeN++;b.rangeInside+=Number(actual>=d.observedRange.low&&actual<=d.observedRange.high);}
   if(t.status==='DESCRIPTIVE_TRAIT_MATCH'){
    const p=t.peerSample;assert.ok(p.appearances>=15&&p.players>=5&&p.games>=5);
    assert.ok([p.average,p.meanDelta].every(Number.isFinite));
    b.matchedGames.add(target.gameId);b.matchedPlayers.add(target.playerKey);
    b.matched.push({actual,baseline,recent,scenario,peerAverage:p.average,peerDeltaReference:Math.max(0,baseline+p.meanDelta)});
   }else assert.equal(t.peerSample.average,null);
  }
 }
 const summaries={};for(const [stat,b] of Object.entries(results)){
  const paired=Object.fromEntries(['baseline','recent','scenario','peerAverage','peerDeltaReference'].map(key=>[key,score(b.matched.map(x=>({estimate:x[key],actual:x.actual})))]));
  summaries[stat]={evaluated:b.baseline.length,distinctGames:b.games.size,distinctPlayers:b.players.size,all:{currentTeam:score(b.baseline),recent5:score(b.recent),averageMinuteScenario:score(b.scenario)},observedRange:{n:b.rangeN,inside:b.rangeInside,frequency:b.rangeN?b.rangeInside/b.rangeN:null},syntheticLine:b.syntheticLine,pairedPeer:{n:b.matched.length,distinctGames:b.matchedGames.size,distinctPlayers:b.matchedPlayers.size,metrics:paired,status:b.matched.length>=30&&b.matchedGames.size>=10?'DESCRIPTIVE_COMPARISON':'SMALL_SAMPLE_ONLY'}};
 }
 return {status:'NCAAB_CHRONOLOGICAL_REFERENCE_AUDIT',evaluated,excluded,stats:summaries,productionEnabled:false,calibrationVerified:false,limitations:['Date-exclusive history; target rows used only for reference grading. Latest per player plus designated historical matchups; not a random/full-season sample.','Correlated players, games and prop categories; paired metrics are descriptive and not independent validation.','Synthetic lines are not sportsbook markets; observed ranges are not calibrated prediction intervals.','Scenario average minutes is historical, not a live injury or minutes forecast. Peer delta is an offline comparison only.']};
}
async function main(){
 const {report,rows}=await batch({offline:true,target:448,dates:DENSE_DATES});
 assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);assert.equal(report.statTypes,11);
 const q=backtest(rows,report.peerContexts);assert.equal(Object.keys(q.stats).length,11);assert.ok(q.evaluated>0);console.log('NCAAB_REFERENCE_BACKTEST',JSON.stringify(q));console.log('NCAAB_BACKTEST_CACHE',JSON.stringify({games:report.completed,rows:report.rows,requests:report.requests}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={backtest,score};
