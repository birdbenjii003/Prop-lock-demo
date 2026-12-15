'use strict';
const assert=require('node:assert/strict');
const {audit}=require('./nhl-scenario-adaptive.cjs');
const rows=[];
for(let i=0;i<60;i++){
 const date=new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10);
 for(const [team,opp,shots,goals] of [['1','2',25,2],['2','1',35,4]])rows.push({gameId:String(i),date,team,opp,playerKey:'nhl:'+team,role:'GOALIE',goalieRole:'STARTER',seconds:3600,stats:{shotsAgainst:shots,goalsAgainst:goals,saves:shots-goals}});
}
const q=audit(rows);
assert.equal(q.games,60);
assert.equal(q.productionEnabled,false);
assert.equal(q.predictiveProbability,null);
for(const b of Object.values(q.results)){
 assert.equal(b.cases,50);
 assert.ok(b.leagueFallback>=30);
 assert.equal(Object.values(b.selected).reduce((a,v)=>a+v,0),50);
 for(const m of Object.values(b.models)){assert.equal(m.n,50);assert.ok(m.brier>=0&&m.brier<=2);assert.ok(Number.isFinite(m.logLoss));}
}
assert.deepEqual(audit([...rows].reverse()),q);
assert.equal(audit(rows.map(r=>({...r,date:'2025-01-01'}))).results.goalMargin.cases,0);
assert.equal(audit(rows.slice(1)).rejected,1);
const prefix=audit(rows.slice(0,80));
for(const b of Object.values(prefix.results))assert.equal(b.leagueFallback,30);
console.log('NHL_SCENARIO_ADAPTIVE_PASS');
