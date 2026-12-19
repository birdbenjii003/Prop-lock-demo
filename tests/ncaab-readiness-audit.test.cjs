'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readiness}=require('../scripts/ncaab-readiness-audit.cjs');
test('readiness measures all 11 categories, distinguishes sparse evidence and never enables production',()=>{
 const rows=[];for(let i=1;i<=6;i++)for(let p=1;p<=2;p++){
  if(p===2&&i<5)continue;
  rows.push({sport:'NCAAB',provider:'ESPN',playerId:String(p),playerKey:'ncaab:espn:'+p,name:'Fixture '+p,gameId:String(100+i),date:'2025-11-0'+i,team:'1',opponent:'2',venueSide:'home',completed:true,minutes:30,points:12,rebounds:4,assists:3,threes:2,steals:1,blocks:1,turnovers:2});
 }
 const q=readiness(rows);assert.equal(q.population.ready,1);assert.equal(q.population.sparse,1);assert.equal(q.sparseProfilesTested,1);assert.equal(Object.keys(q.stats).length,11);assert.equal(q.stats.Points.reports,2);assert.equal(q.stats.Points.deepDiveReady,1);assert.equal(q.stats.Points.sparseWithheld,1);assert.equal(q.stats.Points.allThreeEvidenceReady,0);assert.equal(q.productionEnabled,false);assert.equal(q.foundationComplete,false);
});
