'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sourceCoverage,conditionalDates,returnPlan}=require('../scripts/prop-lock-ncaaf-sparse-audit.cjs');
const dates=Array.from({length:10},(_,i)=>new Date(Date.UTC(2024,8,1+i*7)).toISOString().slice(0,10));
const schedule=dates.map((date,i)=>({id:String(i+1),date,home:'1',away:'2',status:'FINAL'}));
const row=(i,stats,categories)=>({playerKey:'p',team:'1',gameId:String(i+1),date:dates[i],stats,categories,completed:true});
test('missing rare stats never become zero despite other actions',()=>{
 const a=sourceCoverage([row(0,{Carries:5},['rushing']),row(1,{Fumbles:0,Carries:8},['fumbles','rushing']),row(2,{Carries:4},['fumbles','rushing'])]).find(x=>x.stat==='Fumbles');
 assert.equal(a.observed,1);assert.equal(a.explicitZeros,1);assert.equal(a.categoryAbsent,1);assert.equal(a.fieldAbsent,1);assert.equal(a.otherActionWithoutStat,2);
});
test('conditional count requires five earlier dates; resets long gaps and ignores duplicate dates',()=>{
 assert.equal(conditionalDates([...dates.slice(0,6),dates[5]],dates[5]),1);
 assert.equal(conditionalDates([...dates.slice(0,5),'2025-01-01'],dates[0]),0);
});
test('plan only missing scheduled games for repeat return specialists, no mutation or values',()=>{
 const rows=[0,2,4,6].map(i=>row(i,{'Kick Returns':2},['kickReturns']));
 const archive={rows,games:[0,2,4,6].map(i=>schedule[i])};
 const original=JSON.stringify(archive),p=returnPlan(archive,schedule,3);
 assert.equal(JSON.stringify(archive),original);assert.equal(p.plannedGames,3);assert.equal(p.collectionExecuted,false);assert.ok(p.selected.every(g=>!archive.games.some(x=>x.id===g.id)));
 assert.ok(p.potential[0].possibleAdditionalCases>0);assert.equal(p.potential[1].possibleAdditionalCases,0);
 assert.equal(returnPlan(archive,schedule,0).plannedGames,0);
});
test('plan rejects inconsistent schedule and unbounded requests',()=>{
 assert.throws(()=>returnPlan({rows:[],games:[schedule[0]]},schedule.slice(1)),/CONFLICT/);
 assert.throws(()=>returnPlan({rows:[],games:[]},schedule,97),/LIMIT/);
});
