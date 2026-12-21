'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {selectTeams,selectTraitTeams,plan,recover}=require('../scripts/prop-lock-ncaab-calibration-coverage.cjs');
const game=(i,home='1',away='2')=>({id:String(i),home,away,date:'2026-12-'+String(i).padStart(2,'0'),start:'2026-12-'+String(i).padStart(2,'0')+'T20:00:00.000Z',status:'FINAL'});
const schedule=games=>({status:'TEAM_SCHEDULE_OBSERVED',games});
test('team selection uses retained dates, not scores, and is deterministic',()=>{
 const games=[game(1),game(2,'1','3'),game(3,'2','4')];
 assert.deepEqual(selectTeams(games,2),[{team:'1',cachedDays:2},{team:'2',cachedDays:2}]);
 assert.deepEqual(selectTeams(games.reverse(),2),[{team:'1',cachedDays:2},{team:'2',cachedDays:2}]);
 assert.throws(()=>selectTeams([games[0],games[0]]),/CACHE_GAME_CONFLICT/);
 assert.throws(()=>selectTeams(games,13),/INVALID_TEAM_LIMIT/);
});
test('complete trajectories are deduplicated, bounded and checked against existing identities',()=>{
 const a=game(1),b=game(2),c=game(3),d=game(4,'2','3'),existing=new Map([[a.id,a]]);
 assert.deepEqual(plan([schedule([a,b,c]),schedule([b,c,d])],existing,2),[b,c]);
 assert.deepEqual(plan([schedule([a,b,c])],existing,1),[]);
 assert.throws(()=>plan([schedule([{...a,away:'3'}])],existing),/SCHEDULE_IDENTITY_CONFLICT/);
 assert.throws(()=>plan([],existing,97),/INVALID_SUMMARY_LIMIT/);
});
test('failed first source request stops all later calls and preserves cache',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ncaab-recovery-'));try{
  let calls=0;const result=await recover(dir,{games:[game(1)]},{fetcher:async()=>{calls++;return new Response('',{status:429});},pause:async()=>{}});
  assert.equal(calls,1);assert.equal(result.summaryRequests,0);assert.equal(result.completed,0);assert.equal(result.failures.length,1);
  assert.deepEqual(fs.readdirSync(dir),[]);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('trait recovery prefers earlier opponents of later targets, excludes already complete teams and same-day peers',()=>{
 const games=[...Array.from({length:5},(_,i)=>game(i+1,'1',String(20+i))),game(6,'1','99'),game(2,'7','99'),game(6,'8','99')].map((g,i)=>({...g,id:String(i+100)}));
 const p=selectTraitTeams(games);
 assert.ok(p.teams.some(t=>t.team==='7'));assert.ok(!p.teams.some(t=>t.team==='8'));
 assert.ok(!selectTraitTeams(games,new Set(['7'])).teams.some(t=>t.team==='7'));
 assert.deepEqual(selectTraitTeams([...games].reverse()),p);
});
