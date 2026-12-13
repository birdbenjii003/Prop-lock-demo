'use strict';
const assert=require('node:assert/strict');
const {audit}=require('./nhl-scenario-final-audit.cjs');
const rows=[];
for(let i=0;i<12;i++){
 const date='2025-11-'+String(i+1).padStart(2,'0'),gameId=String(i+1);
 for(const [playerId,team,role] of [[1,'1','SKATER'],[2,'1','GOALIE'],[3,'2','GOALIE'],[4,'1','SKATER']]){
  if(playerId===4&&i>=6)continue;
  rows.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,role,position:role==='SKATER'?'C':'G',goalieRole:role==='GOALIE'?'STARTER':null,team,opp:team==='1'?'2':'1',date,gameId,seconds:role==='GOALIE'?3600:i<6?600:1200,venueSide:(i%2===0)===(team==='1')?'home':'away',powerPlaySeconds:role==='SKATER'?i<6?0:120:null,stats:role==='SKATER'?{goals:0,assists:1,points:1,shots:i<6?2:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}:{saves:20+i,shotsAgainst:22+i,goalsAgainst:2}});
 }
}
const a=audit(rows);
assert.equal(Object.keys(a.results).length,11);
for(const [key,b] of Object.entries(a.results)){
 assert.equal(b.cases,key.startsWith('SKATER:')?16:22);
 assert.equal(b.ready,key.startsWith('SKATER:')?8:14);
 assert.equal(b.ready+b.insufficient,b.cases);
 assert.ok(b.opponentReady>0);
}
assert.ok(a.results['SKATER:shots'].personnelContrast>0);
assert.ok(a.results['SKATER:shots'].jointReady>0);
assert.equal(a.liveSourcesVerified,false);
assert.equal(a.productionEnabled,false);
assert.deepEqual(audit([...rows].reverse()),a);
console.log('NHL_SCENARIO_FINAL_AUDIT_PASS');
