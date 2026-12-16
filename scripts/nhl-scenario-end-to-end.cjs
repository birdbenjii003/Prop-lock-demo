'use strict';
const assert=require('node:assert/strict');
const {run,fields}=require('./nhl-research.cjs');
function select(rows){
 const groups=new Map();
 for(const r of rows){const key=r.playerKey+':'+r.role;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 const candidates=[];
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId)));
  const target=a.at(-1),prior=a.filter(r=>r.date<target.date);
  const last=prior.at(-1);if(!last)continue;
  const goalieRole=target.role==='GOALIE'?last.goalieRole:null;
  if(target.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))continue;
  const own=prior.filter(r=>goalieRole===null||r.goalieRole===goalieRole);
  candidates.push({target,goalieRole,depth:own.length});
 }
 const selected=[];
 for(const role of Object.keys(fields)){
  const a=candidates.filter(c=>c.target.role===role).sort((x,y)=>y.depth-x.depth||x.target.playerKey.localeCompare(y.target.playerKey));
  // Two deep histories from distinct teams and one sparse history per role.
  const deep=[];for(const c of a){if(c.depth>=10&&!deep.some(d=>d.target.team===c.target.team))deep.push(c);if(deep.length===2)break;}
  const sparse=a.filter(c=>c.depth<5).at(-1);
  selected.push(...deep,...(sparse?[sparse]:[]));
 }
 return selected;
}
function audit(rows){
 const selected=select(rows),results={};
 for(const role of Object.keys(fields)){
  assert.equal(selected.filter(c=>c.target.role===role&&c.depth>=10).length,2,'Deep cohort missing: '+role);
  assert.equal(selected.filter(c=>c.target.role===role&&c.depth<5).length,1,'Sparse cohort missing: '+role);
 }
 for(const {target,goalieRole,depth} of selected){
  const asOf=target.date,prior=rows.filter(r=>r.date<asOf);
  for(const stat of fields[target.role]){
   const opts={playerKey:target.playerKey,role:target.role,stat,line:1.5,asOf,opponent:target.opp,goalieRole};
   const q=run(prior,opts);
   assert.ok(q.deepDive&&q.scenarios&&q.traitMatch,'Full report missing: '+JSON.stringify({opts,reason:q.reason}));
   const s=q.scenarios.researchSummary,u=s.unifiedEvidence;
   assert.equal(q.evidenceDependence.independentMethods,false);
   assert.equal(q.evidenceDependence.combinedScore,null);
   for(const k of ['workload','environment','personnel','opponentEnvironment','gameEnvironment','personnelImpact','redistribution','gameScript','scenarioLikelihood','playerImpact','interactions','conflicts','liveContext'])assert.ok(s[k]&&u.sections.some(v=>v.key===k));
   for(const x of [s,u]){assert.equal(x.productionEnabled,false);assert.equal(x.independentEvidence,false);assert.equal(x.adjustment,null);}
   assert.equal(s.overProbability,null);assert.equal(s.underProbability,null);assert.equal(s.ranges.predictiveRange,null);
   assert.equal(u.predictiveProbability,null);assert.equal(u.liveAdjustmentEnabled,false);
   assert.equal(s.liveContext.sourceAuthenticated,false);assert.equal(s.liveContext.adjustmentEnabled,false);
   assert.ok(u.flags.includes('SHARED_HISTORICAL_EVIDENCE'));
   assert.equal(u.cases.length,s.playerImpact.cases.filter(c=>c.status==='OBSERVED_ASSOCIATION').length);
   if(depth<5){assert.equal(u.cases.length,0);assert.equal(s.status,'INSUFFICIENT_CURRENT_ROLE');}
   const b=results[target.role+':'+stat]??={reports:0,deep:0,sparse:0,impactReady:0};
   b.reports++;b.deep+=Number(depth>=10);b.sparse+=Number(depth<5);b.impactReady+=Number(u.cases.length>0);
  }
 }
 assert.equal(Object.keys(results).length,11);
 assert.ok(Object.values(results).every(b=>b.reports===3&&b.deep===2&&b.sparse===1));
 return {status:'BOUNDED_END_TO_END_SCENARIO_AUDIT',results,cohort:selected.map(c=>({playerKey:c.target.playerKey,role:c.target.role,team:c.target.team,depth:c.depth})),productionEnabled:false,calibrated:false,limitations:['Deterministic six-player smoke cohort, not exhaustive or independent predictive validation.','Historical cutoff only; no live feed or market verification.','Synthetic line 1.5 is not a market price.']};
}
module.exports={audit,select};
