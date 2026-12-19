'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {choose,boundedFetcher,mergeRows}=require('../scripts/ncaab-slate-collect.cjs');
test('prioritize uncollected teams; do not repeat teams within batch',()=>{
 const games=[{gameId:'1',home:'1',away:'2',start:'a'},{gameId:'2',home:'3',away:'4',start:'b'},{gameId:'3',home:'3',away:'5',start:'c'},{gameId:'4',home:'6',away:'7',start:'d'}];
 assert.deepEqual(choose(games,new Map([['1',5],['2',5]])).map(x=>x.gameId),['2','4']);
});
test('budget counts only network requests, shared scoreboard reused, rate-limit stops',async()=>{
 const root='https://example.com/',source=boundedFetcher(async()=>new Response('{}'),2);
 await source.get(root+'scoreboard');await source.get(root+'scoreboard');await source.get(root+'summary');
 assert.equal((await source.get(root+'another')).status,429);assert.deepEqual(source.stats(),{requests:2,sharedResponses:1,rateLimited:false,budget:2});
 const blocked=boundedFetcher(async()=>new Response('{}',{status:429}),32);await blocked.get(root+'summary');await blocked.get(root+'roster');assert.equal(blocked.stats().requests,1);assert.equal(blocked.stats().rateLimited,true);
});
test('duplicate final player rows reconcile once; conflicting records fail closed',()=>{
 const row={sport:'NCAAB',provider:'ESPN',playerId:'1',playerKey:'ncaab:espn:1',name:'Example',gameId:'1',date:'2026-12-01',team:'1',opponent:'2',completed:true,minutes:20,points:10,rebounds:3,assists:2,threes:1,steals:1,blocks:0,turnovers:1};
 const a={rows:[row],teamEvidence:new Map()};assert.equal(mergeRows([a,a]).rows.length,1);
 assert.throws(()=>mergeRows([a,{...a,rows:[{...row,points:11}]}]),/CROSS_MATCHUP_ROW_CONFLICT/);
});
