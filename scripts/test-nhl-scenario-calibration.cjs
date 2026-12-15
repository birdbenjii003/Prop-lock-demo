'use strict';
const assert=require('node:assert/strict');
const {audit}=require('./nhl-scenario-calibration.cjs');
const rows=[];
for(let i=0;i<15;i++){
 const date=new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10);
 for(const [team,opp,shots,goals] of [['1','2',25,2],['2','1',35,4]])rows.push({gameId:String(i),date,team,opp,playerKey:'nhl:'+team,role:'GOALIE',goalieRole:'STARTER',seconds:3600,stats:{shotsAgainst:shots,goalsAgainst:goals,saves:shots-goals}});
}
const q=audit(rows);
assert.equal(q.games,15);
assert.equal(q.rejected,0);
assert.equal(q.productionEnabled,false);
assert.equal(q.predictiveProbability,null);
for(const b of Object.values(q.results)){
 assert.equal(b.eligible,5);assert.equal(b.teamCases,5);assert.equal(b.directCases,5);
 assert.equal(b.models.team.n,b.models.leagueMatchedTeam.n);
 assert.equal(b.models.direct.n,b.models.teamMatchedDirect.n);
 assert.ok(b.models.team.brier>=0&&b.models.team.brier<=2);
 assert.ok(Number.isFinite(b.models.team.logLoss));
}
assert.deepEqual(audit([...rows].reverse()),q);
assert.equal(audit(rows.map(r=>({...r,date:'2025-01-01'}))).results.goalMargin.eligible,0);
assert.equal(audit(rows.slice(1)).rejected,1);
console.log('NHL_SCENARIO_CALIBRATION_PASS');
