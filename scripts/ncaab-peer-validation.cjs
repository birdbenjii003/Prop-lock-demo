'use strict';
const assert=require('node:assert/strict');
const {NBA_STATS}=require('./nba-history-foundation');
const {createResearch}=require('./ncaab-research.cjs');
const {windowFeatures}=require('./trait-feature-core');
const {latestEligible,loadCache}=require('./ncaab-current-cache-research.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function current(a){if(!a.length)return [];let start=a.length-1;while(start>0&&a[start-1].team===a.at(-1).team)start--;return a.slice(start);}
function buildIndex(rows){
 const byPlayer=new Map(),byOpponent=new Map();
 for(const r of rows){const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}
 for(const a of byPlayer.values()){
  a.sort(order);
  for(let i=0;i<a.length;i++){
   const g=a[i],base=current(a.slice(0,i).filter(r=>r.date<g.date)).slice(-10);
   if(base.length<5||base.at(-1).team!==g.team)continue;
   const candidates=byOpponent.get(g.opponent)??[];candidates.push({g,base,features:new Map()});byOpponent.set(g.opponent,candidates);
  }
 }
 return {byPlayer,byOpponent};
}
function allEligible(index){
 const result=[];
 for(const a of index.byPlayer.values())for(const target of a){
  const prior=a.filter(r=>r.date<target.date);
  const c=current(prior);if(c.length>=5&&c.at(-1).team===target.team)result.push({target,prior});
 }
 return result.sort((a,b)=>order(a.target,b.target)||a.target.playerKey.localeCompare(b.target.playerKey));
}
function control(index,target,stat,playerFeatures){
 const matched=[];
 if(playerFeatures?.status!=='OBSERVED_FEATURES')return {matched,appearances:0,players:0,games:0,ready:false,meanDelta:null};
 const dims=Object.keys(playerFeatures.rates);
 for(const x of index.byOpponent.get(target.opponent)??[]){
  const {g,base}=x;if(g.date>=target.date||g.playerKey===target.playerKey)continue;
  if(!x.features.has(stat))x.features.set(stat,windowFeatures(dims.map(k=>({stat:k,records:base.map(r=>({gameId:r.gameId,date:r.date,team:r.team,opp:r.opponent,minutes:r.minutes,value:NBA_STATS[k](r)}))})),dims,{before:g.date,scale:40}));
  const f=x.features.get(stat);
  if(f.status!=='OBSERVED_FEATURES'||Math.abs(f.averageMinutes-playerFeatures.averageMinutes)>5)continue;
  matched.push({playerKey:g.playerKey,gameId:g.gameId,delta:NBA_STATS[stat](g)-mean(base.map(NBA_STATS[stat]))});
 }
 const players=new Set(matched.map(x=>x.playerKey)).size,games=new Set(matched.map(x=>x.gameId)).size,ready=matched.length>=15&&players>=5&&games>=5;
 return {matched,appearances:matched.length,players,games,ready,meanDelta:ready?mean(matched.map(x=>x.delta)):null};
}
function score(items,key){
 if(!items.length)return {n:0,mae:null,bias:null};
 const errors=items.map(x=>x[key]-x.actual);assert.ok(errors.every(Number.isFinite));
 return {n:errors.length,mae:mean(errors.map(Math.abs)),bias:mean(errors)};
}
function paired(items,keys){
 const players=new Set(items.map(x=>x.playerKey)).size,games=new Set(items.map(x=>x.gameId)).size;
 return {n:items.length,players,games,metrics:Object.fromEntries(keys.map(k=>[k,score(items,k)])),status:items.length>=30&&games>=10?'DESCRIPTIVE_COMPARISON':'SMALL_OR_EMPTY_SAMPLE'};
}
function audit(rows,{teamEvidence,allTargets=false}={}){
 const index=buildIndex(rows),targets=allTargets?allEligible(index):latestEligible(rows),engine=createResearch(rows,{teamEvidence}),stats={};
 for(const [stat,read] of Object.entries(NBA_STATS)){
  const counts={targets:0,playerFeaturesUnavailable:0,opponentAppearances:0,baselineEligible:0,featuresEligible:0,workloadEligible:0,strictMatched:0,strictReady:0,controlReady:0,strictNo15:0,strictNo5Players:0,strictNo5Games:0,maxStrictAppearances:0,maxStrictPlayers:0,maxStrictGames:0},strict=[],workload=[];
  for(const {target,prior} of targets){
   const q=engine.run({playerKey:target.playerKey,stat,line:Math.floor(mean(prior.map(read)))+.5,asOf:target.date,opponent:target.opponent});
   assert.equal(q.projection_enabled,false);assert.ok(q.deepDive.currentTeam.games>=5);
   const t=q.traitMatch,p=t.peerSample,f=t.peerFunnel,ctrl=control(index,target,stat,t.playerFeatures);
   counts.targets++;counts.playerFeaturesUnavailable+=Number(t.playerFeatures.status!=='OBSERVED_FEATURES');
   for(const k of ['opponentAppearances','baselineEligible','featuresEligible','workloadEligible'])counts[k]+=f[k];
   counts.strictMatched+=f.traitMatched;
   assert.equal(ctrl.appearances,f.workloadEligible,'Control must use identical pre-trait candidate pool');
   counts.maxStrictAppearances=Math.max(counts.maxStrictAppearances,p.appearances);counts.maxStrictPlayers=Math.max(counts.maxStrictPlayers,p.players);counts.maxStrictGames=Math.max(counts.maxStrictGames,p.games);
   counts.strictNo15+=Number(p.appearances<15);counts.strictNo5Players+=Number(p.players<5);counts.strictNo5Games+=Number(p.games<5);
   const baseline=q.deepDive.currentTeam.average,item={playerKey:target.playerKey,gameId:target.gameId,actual:read(target),baseline};
   if(ctrl.ready){counts.controlReady++;workload.push({...item,workloadDelta:Math.max(0,baseline+ctrl.meanDelta)});}
   if(t.status==='DESCRIPTIVE_TRAIT_MATCH'){
    assert.ok(ctrl.ready&&p.appearances>=15&&p.players>=5&&p.games>=5);counts.strictReady++;
    strict.push({...item,strictAverage:p.average,strictDelta:Math.max(0,baseline+p.meanDelta),workloadDelta:Math.max(0,baseline+ctrl.meanDelta)});
   }else assert.equal(p.average,null);
  }
  stats[stat]={counts,strictPaired:paired(strict,['baseline','strictAverage','strictDelta','workloadDelta']),workloadPaired:paired(workload,['baseline','workloadDelta'])};
 }
 return {targets:targets.length,distinctPlayers:new Set(targets.map(x=>x.target.playerKey)).size,distinctGames:new Set(targets.map(x=>x.target.gameId)).size,stats,selection:allTargets?'ALL_DATE_EXCLUSIVE_ELIGIBLE_APPEARANCES':'LATEST_HELD_OUT_PER_PLAYER',productionEnabled:false,calibrationVerified:false};
}
async function main(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),season=Number(today.slice(0,4))+(Number(today.slice(5,7))>=8?1:0);
 const currentCache=loadCache({season}),current=audit(currentCache.rows,{teamEvidence:currentCache.teamEvidence,allTargets:true});
 const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),prior=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(prior.report.status,'BOUNDED_HISTORY_READY');assert.equal(prior.report.requests,0);
 const historical=audit(prior.rows,{teamEvidence:prior.teamEvidence});
 console.log('NCAAB_PEER_VALIDATION',JSON.stringify({status:'PAIRED_PEER_DIAGNOSTIC_COMPLETE',current:{...current,cacheGames:currentCache.games.length},prior:{...historical,cacheGames:prior.report.completed},requests:0,productionEnabled:false,calibrationVerified:false,limitations:['Separate current and prior season strata. Same held-out targets within comparisons, date-exclusive features.','Workload-only control is experimental; uses identical 15 appearances, 5 players and 5 games gate. No change to Trait Match production rules.','Selected historical games, correlated appearances and synthetic lines are not independent calibration. Small or empty samples cannot establish predictive value.']}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={buildIndex,allEligible,control,audit,paired};
