'use strict';
const assert=require('node:assert/strict');
const {createResearch}=require('./ncaab-research.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
function audit(rows,contexts=[]){
 const groups=new Map();
 for(const r of rows){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 const candidates=[];
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
  const target=a.at(-1),prior=a.filter(r=>r.date<target.date),last=prior.at(-1);if(!last||last.team===target.opponent)continue;
  let start=prior.length-1;while(start>0&&prior[start-1].team===last.team)start--;
  candidates.push({target,prior,current:prior.slice(start)});
 }
 candidates.sort((a,b)=>b.current.length-a.current.length||a.target.playerKey.localeCompare(b.target.playerKey));
 const choose=(ready)=>{const x=candidates.filter(c=>(c.current.length>=5)===ready),out=[],teams=new Set();for(const c of x){if(teams.has(c.target.team))continue;teams.add(c.target.team);out.push(c);if(out.length===8)break;}return out;};
 const ready=choose(true),sparse=choose(false);assert.ok(ready.length>0&&sparse.length>0,'Need both ready and sparse cohorts');
 const engine=createResearch(rows),results={};
 for(const {target,prior,current} of [...ready,...sparse])for(const [stat,read] of Object.entries(NBA_STATS)){
  const center=prior.reduce((s,r)=>s+read(r),0)/prior.length,opts={playerKey:target.playerKey,stat,line:Math.floor(center)+.5,asOf:target.date,opponent:target.opponent},q=engine.run(opts);
  assert.ok(q.deepDive&&q.scenarios&&q.traitMatch,'Report unavailable: '+JSON.stringify({opts,reason:q.reason}));
  const d=q.deepDive,s=q.scenarios,t=q.traitMatch;assert.equal(d.all.games,prior.length);assert.equal(d.currentTeam.games,current.length);
  assert.equal(t.opponent,target.opponent);assert.equal(d.headToHead.games,current.filter(r=>r.opponent===target.opponent).length);
  if(current.length>=5){
   const values=current.map(read),m=values.reduce((sum,v)=>sum+v,0)/values.length;
   assert.equal(d.currentTeam.average,m);assert.equal(d.currentTeam.lineComparison.above,values.filter(v=>v>opts.line).length);
   assert.equal(d.currentTeam.lineComparison.below,values.filter(v=>v<opts.line).length);
   assert.ok(s.references.length===3);assert.ok(s.references.every(r=>r.kind==='CONDITIONAL'));
  }else{assert.equal(d.currentTeam.average,null);assert.equal(s.references.length,0);assert.equal(t.peerSample.average,null);}
  if(t.status==='DESCRIPTIVE_TRAIT_MATCH')assert.ok(t.peerSample.appearances>=15&&t.peerSample.players>=5&&t.peerSample.games>=5);
  else assert.equal(t.peerSample.average,null);
  for(const x of [d,s,t]){assert.equal(x.productionEnabled,false);assert.equal(x.overProbability,null);assert.equal(x.underProbability,null);assert.equal(x.predictiveRange,null);}
  assert.equal(q.projection_enabled,false);assert.equal(q.adjustedRange,null);assert.equal(q.evidenceDependence.combinedScore,null);
  assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
  const b=results[stat]??={reports:0,ready:0,sparse:0,peerReady:0,conflicting:0};b.reports++;b.ready+=Number(current.length>=5);b.sparse+=Number(current.length<5);b.peerReady+=Number(t.status==='DESCRIPTIVE_TRAIT_MATCH');b.conflicting+=Number(d.conflicts.length>0);
 }
 const peerDiagnostic={};
 // Census of latest held-out appearances for players with usable pre-game current-team history.
 // Do not choose targets using their outcomes or relax the existing match thresholds.
 for(const {target,prior,current} of candidates.filter(c=>c.current.length>=5&&c.current.at(-1).team===c.target.team))for(const [stat,read] of Object.entries(NBA_STATS)){
  const center=prior.reduce((s,r)=>s+read(r),0)/prior.length,q=engine.run({playerKey:target.playerKey,stat,line:Math.floor(center)+.5,asOf:target.date,opponent:target.opponent});
  const t=q.traitMatch;assert.ok(t);const f=t.peerFunnel,p=t.peerSample;
  assert.ok(f.opponentAppearances>=f.baselineEligible&&f.baselineEligible>=f.featuresEligible&&f.featuresEligible>=f.workloadEligible&&f.workloadEligible>=f.traitMatched);assert.equal(f.traitMatched,p.appearances);
  const b=peerDiagnostic[stat]??={evaluated:0,peerReady:0,playerTraitsMissing:0,opponentGamesBelow5:0,baselineEmpty:0,featuresEmpty:0,workloadEmpty:0,traitEmpty:0,matchedBelowGate:0,maxMatchedAppearances:0,maxMatchedPlayers:0,maxMatchedGames:0};b.evaluated++;
  b.maxMatchedAppearances=Math.max(b.maxMatchedAppearances,p.appearances);b.maxMatchedPlayers=Math.max(b.maxMatchedPlayers,p.players);b.maxMatchedGames=Math.max(b.maxMatchedGames,p.games);
  if(t.status==='DESCRIPTIVE_TRAIT_MATCH'){b.peerReady++;assert.ok(p.appearances>=15&&p.players>=5&&p.games>=5);}
  else {assert.equal(p.average,null);if(t.playerFeatures.status!=='OBSERVED_FEATURES')b.playerTraitsMissing++;else if(t.opponentObserved.games<5)b.opponentGamesBelow5++;else if(!f.baselineEligible)b.baselineEmpty++;else if(!f.featuresEligible)b.featuresEmpty++;else if(!f.workloadEligible)b.workloadEmpty++;else if(!f.traitMatched)b.traitEmpty++;else b.matchedBelowGate++;}
 }
 const linkedContexts=[];
 for(const context of contexts){
  const targets=rows.filter(r=>r.gameId===context.gameId&&r.team===context.team&&r.opponent===context.opponent&&r.date===context.date);assert.ok(targets.length>0,'Missing target game rows');
  const stats={};for(const target of targets){const prior=(groups.get(target.playerKey)??[]).filter(r=>r.date<target.date);if(!prior.length||prior.at(-1).team!==target.team)continue;for(const [stat,read] of Object.entries(NBA_STATS)){
   const q=engine.run({playerKey:target.playerKey,stat,line:Math.floor(prior.reduce((sum,r)=>sum+read(r),0)/prior.length)+.5,asOf:target.date,opponent:target.opponent});const t=q.traitMatch;assert.ok(t);const p=t.peerSample;
   const v=stats[stat]??={evaluated:0,opponentGames:0,baselineEligibleMax:0,maxMatches:0,ready:0};v.evaluated++;v.opponentGames=Math.max(v.opponentGames,t.opponentObserved.games);v.baselineEligibleMax=Math.max(v.baselineEligibleMax,t.peerFunnel.baselineEligible);v.maxMatches=Math.max(v.maxMatches,p.appearances);v.ready+=Number(t.status==='DESCRIPTIVE_TRAIT_MATCH');if(t.status==='DESCRIPTIVE_TRAIT_MATCH')assert.ok(p.appearances>=15&&p.players>=5&&p.games>=5);else assert.equal(p.average,null);
  }}linkedContexts.push({gameId:context.gameId,team:context.team,opponent:context.opponent,date:context.date,stats});
 }
 return {status:'BOUNDED_NCAAB_RESEARCH_INTEGRATION_AUDIT',linkedContexts,peerDiagnostic,readyPlayers:ready.length,sparsePlayers:sparse.length,results,productionEnabled:false,independentValidation:false,limitations:['One historical cutoff per selected player; synthetic lines; no market or live feed verification.','College conference and rotation evidence unverified.']};
}
module.exports={audit};
