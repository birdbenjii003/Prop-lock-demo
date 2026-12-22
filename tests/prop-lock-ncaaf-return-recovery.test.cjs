'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {selection,summarize}=require('../scripts/prop-lock-ncaaf-return-recovery.cjs');
const dates=Array.from({length:12},(_,i)=>new Date(Date.UTC(2024,7,31+i*7)).toISOString().slice(0,10));
const schedule=dates.flatMap((date,i)=>[{id:String(i+1),home:'1',away:'2',status:'FINAL',date},{id:String(i+101),home:'3',away:'4',status:'FINAL',date}]);
const games=schedule.filter((g,i)=>i%2===0&&[0,4,8,12].includes(i));
const rows=games.map(g=>({playerKey:'p',team:'1',date:g.date,gameId:g.id,stats:{'Kick Returns':1},categories:['kickReturns'],completed:true}));
test('prioritizes known specialists, no duplicate or cached games, fixed request cap',()=>{
 const original=JSON.stringify({games,rows});
 const p=selection({games,rows},schedule,5);
 assert.equal(p.targeted,5);assert.equal(p.trajectory,0);assert.equal(p.additions.length,5);
 assert.ok(p.additions.every(g=>g.home==='1'&&!games.includes(g)));
 assert.equal(JSON.stringify({games,rows}),original);
});
test('no unsupported counts, extra capacity can only complete schedules',()=>{
 const p=selection({games,rows},schedule,20);
 assert.ok(p.targeted>0);assert.ok(p.trajectory>0);
 assert.equal(p.additions.length,new Set(p.additions.map(g=>g.id)).size);
 assert.ok(p.additions.length<=20);assert.throws(()=>selection({games,rows},schedule,97),/LIMIT/);
});
test('summary reports actual measured metrics and unchanged evidence gates',()=>{
 const coverage={calibrationReady:false,evaluationReady:true};
 assert.deepEqual(summarize({measuredScopes:32,totalScopes:46,results:[{stat:'Kick Returns',coverage,metrics:null},{stat:'Receptions',metrics:{}}]}),{measured:32,total:46,returns:[{stat:'Kick Returns',coverage,measured:false}]});
});
