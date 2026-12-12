'use strict';
const assert=require('node:assert/strict');
const {audit}=require('./nhl-deep-dive-final-audit.cjs');
const {run,fields}=require('./nhl-research.cjs');
const rows=[];
for(const role of ['SKATER','GOALIE'])for(let i=0;i<12;i++){
 const playerId=role==='SKATER'?1:2;
 rows.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,role,position:role==='SKATER'?'C':'G',goalieRole:role==='GOALIE'?'STARTER':null,team:i<9?'1':'2',opp:'3',date:'2025-11-'+String(i+1).padStart(2,'0'),gameId:String(i+1),seconds:role==='SKATER'?1200:3600,venueSide:'home',stats:role==='SKATER'?{goals:0,assists:1,points:1,shots:i%4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}:{saves:20+i,shotsAgainst:22+i,goalsAgainst:2}});
}
const a=audit(rows);
assert.equal(Object.keys(a.results).length,11);
for(const b of Object.values(a.results)){assert.equal(b.cases,11);assert.equal(b.ready,7);assert.equal(b.insufficient,4);assert.equal(b.roleBoundaries,2);}
assert.equal(a.productionEnabled,false);
for(const role of Object.keys(fields))for(const stat of fields[role]){
 const q=run(rows,{playerKey:role==='SKATER'?'nhl:1':'nhl:2',role,stat,line:1.5,asOf:'2025-11-10',opponent:'3',goalieRole:role==='GOALIE'?'STARTER':null});
 assert.equal(q.deepDive.researchSummary.history.all.games,9);
 assert.equal(q.projection_enabled,false);
 assert.equal(q.deepDive.researchSummary.ranges.predictiveRange,null);
}
assert.equal(run(rows,{playerKey:'nhl:1',role:'SKATER',stat:'shots',line:1.5,asOf:'2025-11-01'}).reason,'PLAYER_HISTORY_UNAVAILABLE');
assert.equal(run([...rows,rows[0]],{playerKey:'nhl:1',role:'SKATER',stat:'shots',line:1.5,asOf:'2025-11-10'}).reason,'HISTORY_CONFLICT');
console.log('NHL_DEEP_DIVE_FINAL_AUDIT_PASS');
