'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {gaps,batch}=require('../scripts/prop-lock-ncaaf-return-completion.cjs');
const dates=Array.from({length:12},(_,i)=>new Date(Date.UTC(2024,7,31+i*7)).toISOString().slice(0,10));
const schedule=dates.flatMap((date,i)=>[{id:String(i+1),home:'1',away:'2',status:'FINAL',date},{id:String(i+101),home:'3',away:'4',status:'FINAL',date}]);
const games=schedule.filter((g,i)=>[0,4,8,12].includes(i));
const rows=games.map(g=>({playerKey:'p',team:'1',date:g.date,gameId:g.id,stats:{'Kick Returns':1,'Punt Returns':2},categories:['kickReturns','puntReturns'],completed:true}));
test('only deficient families remain and gates are not lowered',()=>{
 const b={results:[{stat:'Kick Returns',coverage:{calibrationReady:false,evaluationReady:true}},{stat:'Punt Returns',coverage:{calibrationReady:true,evaluationReady:false}}]};
 assert.deepEqual(gaps(b,'prior'),['Kick Returns']);assert.deepEqual(gaps(b,'current'),['Punt Returns']);
});
test('focus plans are immutable, bounded, and exclude cached summaries',()=>{
 const original=JSON.stringify({games,rows}),p=batch({games,rows},schedule,['Kick Returns'],5);
 assert.equal(p.targeted,5);assert.equal(p.additions.length,5);assert.ok(p.additions.every(g=>!games.includes(g)));
 assert.equal(JSON.stringify({games,rows}),original);assert.deepEqual(batch({games,rows},schedule,[]).additions,[]);
 assert.throws(()=>batch({games,rows},schedule,['Fumbles'],5),/INVALID/);
});
test('fallback chooses whole team trajectories without duplicate game IDs',()=>{
 const p=batch({games,rows},schedule,['Kick Returns'],20);
 assert.ok(p.trajectory>0);assert.equal(new Set(p.additions.map(g=>g.id)).size,p.additions.length);assert.ok(p.additions.length<=20);
});
