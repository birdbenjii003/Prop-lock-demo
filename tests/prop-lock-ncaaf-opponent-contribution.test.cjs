'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {relative,adjustment,compare,coverage}=require('../scripts/prop-lock-ncaaf-opponent-contribution.cjs');
const field='Team rushing yards';
function index(){
 const m=new Map(),a=[];
 for(let i=1;i<=5;i++){const t='t'+i;
  m.set(t,[1,2,3].map(d=>({date:'2025-09-0'+d,sourceProduced:{[field]:100}})));
  a.push({gameId:String(i),date:'2025-09-'+(10+i),opponent:t,sourceAllowed:{[field]:150}});
 }
 m.set('opp',a);return m;
}
test('source team context requires five strictly prior paired games and distinct teams',()=>{
 const m=index();assert.equal(relative(m,'opp','Rushing Yards','2025-09-15').delta,null);
 const c=relative(m,'opp','Rushing Yards','2025-09-16');assert.equal(c.pairs,5);assert.equal(c.teams,5);assert.equal(c.delta,.5);
 assert.ok(Math.abs(adjustment(100,c).value-108.75)<1e-9);
 m.get('opp').push({gameId:'6',date:'2025-09-16',opponent:'t1',sourceAllowed:{[field]:999}});
 m.get('t1').push({date:'2025-09-11',sourceProduced:{[field]:999}});
 assert.deepEqual(relative(m,'opp','Rushing Yards','2025-09-16'),c);
});
test('no fallback from unsupported fields, no adjustment for missing evidence or negative references',()=>{
 const c=relative(index(),'opp','Sacks','2025-09-16');assert.equal(c.status,'UNSUPPORTED_CONTEXT_METRIC');
 assert.deepEqual(adjustment(10,c),{eligible:false,value:10});
 assert.equal(adjustment(-5,relative(index(),'opp','Rushing Yards','2025-09-16')).eligible,false);
});
test('paired sample gate remains strict and cannot be satisfied by repeated game or player',()=>{
 const a=Array.from({length:100},(_,i)=>({game:'g'+i,playerKey:'p'+i,actual:3,reference:5,context:{eligible:true,value:4}}));
 assert.deepEqual(compare(a).paired,{referenceMAE:2,contextMAE:1});
 assert.equal(compare(a.map(x=>({...x,game:'one'}))).paired,null);
 assert.equal(compare(a.map(x=>({...x,playerKey:'one'}))).paired,null);
});
test('coverage does not turn missing stats or zero-only appearances into participation',()=>{
 const rows=[{playerKey:'p',team:'t',date:'2025-01-01',completed:true,categories:['defensive'],stats:{Sacks:0}},{playerKey:'p',team:'t',date:'2025-01-02',completed:true,categories:['defensive'],stats:{Sacks:.5,'Total Tackles':1}}];
 const c=coverage(rows).find(r=>r.stat==='Sacks');assert.deepEqual(c,{stat:'Sacks',observed:2,explicitZero:1,participationSupported:1,unsupportedZero:1,playerTeamHistoriesWithSix:0});
 assert.equal(coverage(rows).find(r=>r.stat==='Rushing Yards').observed,0);
});
