'use strict';
const assert=require('node:assert/strict');
const {audit}=require('./nhl-trait-final-audit.cjs');
const rows=[];
for(const role of ['SKATER','GOALIE'])for(let p=1;p<=16;p++)for(let i=1;i<=12;i++){
 const playerId=p+(role==='GOALIE'?100:0);
 rows.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,role,position:role==='SKATER'?'C':'G',goalieRole:role==='GOALIE'?'STARTER':null,team:'1',opp:'2',date:'2025-11-'+String(i).padStart(2,'0'),gameId:String(i*1000+p),seconds:role==='SKATER'?1200:3600,powerPlaySeconds:role==='SKATER'?120:null,venueSide:'home',stats:role==='SKATER'?{goals:1,assists:1,points:2,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}:{saves:27,shotsAgainst:30,goalsAgainst:3}});
}
const q=audit(rows,{stride:8});
assert.equal(Object.keys(q.results).length,11);
assert.equal(q.productionEnabled,false);
assert.equal(q.independentValidation,false);
assert.equal(q.sampling.tested.SKATER,22);
assert.equal(q.sampling.tested.GOALIE,22);
for(const r of Object.values(q.results)){
 assert.equal(r.cases,22);
 assert.equal(r.expanded.cases,6);
 assert.ok(r.expanded.patternsTested>0);
 assert.ok(r.expanded.reliabilityTested>=r.expanded.patternsTested);
 assert.equal(Object.values(r.expanded.reliabilityCounts).reduce((n,v)=>n+v,0),r.expanded.reliabilityTested);
 assert.equal(r.ready+r.insufficient,r.cases);
 assert.ok(r.ready>0&&r.insufficient>0);
 assert.ok(r.matchedSample>0&&r.weightedReference>0&&r.conversion>0);
}
assert.deepEqual(audit([...rows].reverse(),{stride:8}),q);
assert.throws(()=>audit([...rows,rows[0]]));
console.log('NHL_TRAIT_FINAL_AUDIT_PASS');
