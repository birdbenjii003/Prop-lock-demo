'use strict';
const assert=require('node:assert/strict');
const {scenarioSummary}=require('./nhl-scenario-summary.cjs');
const {run,fields}=require('./nhl-research.cjs');
const s={status:'HYPOTHETICAL_ICE_TIME',workloadSensitivity:{status:'HYPOTHETICAL_WORKLOAD_SCENARIOS',games:10,cases:[{id:'LOW_WORKLOAD',estimate:2}],ratePerMinute:.2},interactions:{cases:[{status:'OBSERVED_JOINT_SAMPLE'},{status:'INSUFFICIENT_JOINT_SAMPLE'}]},conflictAnalysis:{status:'OBSERVED_DISAGREEMENT',refs:[{kind:'OBSERVED',value:2},{kind:'HYPOTHETICAL',value:4}],flags:[{code:'ENVIRONMENT_CONTRAST'}],missing:['VERIFIED_INJURIES'],observedSpan:{low:2,high:3},hypotheticalSpan:{low:1,high:4}},liveContext:{status:'CONTEXT_SCREENED_NOT_VERIFIED',fields:{venue:{status:'FRESH_UNAUTHENTICATED',value:'home'},availability:{status:'STALE',value:'AVAILABLE'}}}};
const opts={stat:'shots',line:3.5,role:'SKATER',opponent:'2'};
const x=scenarioSummary(s,opts);
assert.equal(x.status,'DESCRIPTIVE_SCENARIOS_READY');
assert.equal(x.workload.cases.length,1);
assert.equal(x.interactions.eligibleCases.length,1);
assert.equal(x.interactions.insufficientCases,1);
assert.equal(x.conflicts.observedReferences.length,1);
assert.equal(x.conflicts.hypotheticalReferences.length,1);
assert.equal(x.liveContext.fields.venue.reportedValue,'home');
assert.equal(x.liveContext.fields.venue.usableForAdjustment,false);
assert.equal(x.liveContext.fields.availability.reportedValue,null);
assert.equal(x.ranges.predictiveRange,null);
assert.equal(x.adjustment,null);
assert.equal(x.productionEnabled,false);
assert.equal(x.independentEvidence,false);
assert.ok(x.warnings.includes('OBSERVED_DISAGREEMENT'));
assert.ok(x.warnings.includes('CONTEXT_availability:STALE'));
assert.equal(scenarioSummary({status:'GOALIE_ROLE_REQUIRED'},{...opts,role:'GOALIE'}).status,'GOALIE_ROLE_REQUIRED');
assert.equal(scenarioSummary({},opts).status,'INSUFFICIENT_CURRENT_ROLE');
assert.equal(scenarioSummary(s,{...opts,line:null}).status,'LINE_UNAVAILABLE');
assert.deepEqual(JSON.parse(JSON.stringify(x)),x);
const rows=[];
for(const role of ['SKATER','GOALIE'])for(let i=0;i<12;i++){
 const playerId=role==='SKATER'?1:2;
 rows.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,role,position:role==='SKATER'?'C':'G',goalieRole:role==='GOALIE'?'STARTER':null,team:'1',opp:'3',date:'2025-11-'+String(i+1).padStart(2,'0'),gameId:String(i+1),seconds:role==='SKATER'?1200:3600,venueSide:'home',stats:role==='SKATER'?{goals:0,assists:1,points:1,shots:i%4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}:{saves:20+i,shotsAgainst:22+i,goalsAgainst:2}});
}
for(const role of Object.keys(fields))for(const stat of fields[role]){
 const q=run(rows,{playerKey:role==='SKATER'?'nhl:1':'nhl:2',role,stat,line:1.5,asOf:'2025-11-10',opponent:'3',goalieRole:role==='GOALIE'?'STARTER':null});
 const r=q.scenarios.researchSummary;
 assert.equal(r.status,'DESCRIPTIVE_SCENARIOS_READY');
 assert.equal(r.workload.games,9);
 assert.equal(r.liveContext.status,'CONTEXT_NOT_SUPPLIED');
 assert.equal(r.ranges.predictiveRange,null);
 assert.equal(q.deepDive.researchSummary.history.all.games,9);
 assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
}
console.log('NHL_SCENARIO_SUMMARY_PASS');
