'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildIndex,allEligible,control,audit,paired}=require('../scripts/ncaab-peer-validation.cjs');
function fixture(){
 const rows=[];
 for(let i=1;i<=12;i++)for(let p=1;p<=12;p++){
  const team=p<=6?'1':'2',opponent=team==='1'?'2':'1';
  rows.push({sport:'NCAAB',provider:'ESPN',playerId:String(p),playerKey:'ncaab:espn:'+p,name:'Fixture '+p,gameId:String(100+i),date:'2026-11-'+String(i).padStart(2,'0'),team,opponent,venueSide:team==='1'?'home':'away',completed:true,minutes:20,points:10,rebounds:4,assists:2,threes:1,steals:1,blocks:0,turnovers:1});
 }
 return rows;
}
test('control excludes same-date, future and self, requires same-team five earlier games',()=>{
 const rows=fixture(),idx=buildIndex(rows),target=rows.find(r=>r.playerId==='1'&&r.date==='2026-11-11'),features={status:'OBSERVED_FEATURES',averageMinutes:20,rates:{Points:20,Assists:4,'Three Pointers Made':2}};
 const c=control(idx,target,'Points',features);assert.equal(c.appearances,25);assert.equal(c.players,5);assert.equal(c.games,5);assert.equal(c.ready,true);assert.equal(c.meanDelta,0);
 assert.equal(allEligible(idx).length,84);
 const early=control(idx,{...target,date:'2026-11-07'},'Points',features);assert.equal(early.appearances,5);assert.equal(early.ready,false);assert.equal(early.meanDelta,null);
});
test('paired strict and workload comparisons use identical held-out actuals, no production activation',()=>{
 const q=audit(fixture());const s=q.stats.Points;
 assert.equal(q.targets,12);assert.equal(s.strictPaired.n,12);assert.equal(s.workloadPaired.n,12);assert.equal(s.strictPaired.metrics.baseline.mae,0);assert.equal(s.strictPaired.metrics.strictDelta.mae,0);assert.equal(s.strictPaired.status,'SMALL_OR_EMPTY_SAMPLE');assert.equal(q.productionEnabled,false);
});
test('empty paired samples do not produce misleading zero error',()=>{
 const p=paired([],['baseline']);assert.equal(p.metrics.baseline.mae,null);assert.equal(p.n,0);
});
