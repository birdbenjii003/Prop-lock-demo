'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {plan,fill,sparseEvidence}=require('../scripts/prop-lock-ncaaf-calibration-coverage.cjs');
const date=d=>new Date(Date.UTC(2025,8,1+d*7)).toISOString().slice(0,10);
const games=Array.from({length:12},(_,d)=>Array.from({length:20},(_,i)=>({id:String(d*100+i+1),date:date(d),start:date(d)+'T18:00:00Z',home:String(i+1),away:String(100+i),status:'FINAL'}))).flat();
test('selection preserves retained games, prioritizes balanced repeat histories and caps requests',()=>{
 const existing=new Set(games.filter(g=>Number(g.id)%100<=8).map(g=>g.id)),p=plan(games,existing);
 assert.ok(p.newSummaryRequests<=96);assert.ok(p.after.selectedGames<=192);
 assert.ok(p.after.calibrationDistinctGames>p.before.calibrationDistinctGames);
 assert.ok(p.after.holdoutDistinctGames>p.before.holdoutDistinctGames);
 assert.ok(p.additions.every(g=>!existing.has(g.id)));
 assert.equal(new Set(p.additions.map(g=>g.id)).size,p.additions.length);
 assert.deepEqual(plan([...games].reverse(),existing),p);
 assert.throws(()=>plan(games,new Set(['999999'])),/COMPLETE_RETAINED/);
 assert.throws(()=>plan(games,existing,{target:481}),/INVALID_COVERAGE_PLAN/);
 const limited=plan(games,existing,{target:100,maxNew:4});assert.equal(limited.newSummaryRequests,0); // no full trajectory fits
});
test('bounded fill validates final identity, skips retained files and never retries a failed request',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ncaaf-coverage-'));
 try{
  const [a,b,c]=games,competitors=g=>[{homeAway:'home',team:{id:g.home},score:'10'},{homeAway:'away',team:{id:g.away},score:'7'}],status={type:{name:'STATUS_FINAL',completed:true}};
  const raw=g=>({header:{id:g.id,competitions:[{id:g.id,date:g.start,status,competitors:competitors(g)}]},boxscore:{players:[g.home,g.away].map((team,i)=>({team:{id:team},statistics:[{name:'rushing',keys:['rushingYards','rushingAttempts'],athletes:[{athlete:{id:String(999+i),displayName:'Fixture'},stats:['50','10']}]}]}))}});
  let calls=0;
  const r=await fill(dir,[a,b,c],{pause:async()=>{},fetcher:async()=>{calls++;return calls===1?new Response(JSON.stringify(raw(a)),{status:200}):new Response('',{status:429});}});
  assert.equal(r.requests,2);assert.equal(r.completed,1);assert.equal(r.failed[0].gameId,b.id);assert.equal(calls,2);assert.ok(fs.existsSync(path.join(dir,'game-'+a.id+'.json')));
  const cached=await fill(dir,[a],{fetcher:async()=>{throw Error('UNNECESSARY_FETCH');}});assert.equal(cached.requests,0);
  await assert.rejects(fill(dir,games.slice(0,97)),/REQUEST_BUDGET_EXCEEDED/);
  const conflict=await fill(dir,[b],{fetcher:async()=>new Response(JSON.stringify(raw(c)),{status:200})});assert.equal(conflict.completed,0);assert.equal(conflict.failed.length,1);assert.ok(!fs.existsSync(path.join(dir,'game-'+b.id+'.json')));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('later recovery retains the first 192 games, caps each batch at 96 and stops at the 480-game ceiling',()=>{
 const full=Array.from({length:12},(_,d)=>Array.from({length:40},(_,i)=>({id:String(d*100+i+1),date:date(d),home:String(i+1),away:String(100+i),status:'FINAL'}))).flat();
 const existing=new Set(full.filter(g=>Number(g.id)%100<=16).map(g=>g.id));
 assert.equal(existing.size,192);
 const p=plan(full,existing);assert.equal(p.before.selectedGames,192);assert.equal(p.newSummaryRequests,96);assert.equal(p.after.selectedGames,288);
 assert.ok(p.after.holdoutDistinctGames>p.before.holdoutDistinctGames);
 const next=new Set([...existing,...p.additions.map(g=>g.id)]),q=plan(full,next);assert.equal(q.newSummaryRequests,96);assert.equal(q.after.selectedGames,384);
 const third=new Set([...next,...q.additions.map(g=>g.id)]),r=plan(full,third);assert.equal(r.newSummaryRequests,96);assert.equal(r.after.selectedGames,480);
 const done=plan(full,new Set([...third,...r.additions.map(g=>g.id)]));assert.equal(done.newSummaryRequests,0);assert.equal(done.after.selectedGames,480);
});

test('sparse evidence distinguishes source absence from recorded zero and counts distinct player-team histories',()=>{
 const rows=[...Array.from({length:6},(_,i)=>({playerKey:'a',team:'1',gameId:String(i),stats:{Fumbles:i===0?1:0}})),{playerKey:'b',team:'1',gameId:'1',stats:{}}];
 const f=sparseEvidence(rows).find(x=>x.stat==='Fumbles');
 assert.deepEqual(f,{stat:'Fumbles',observedRows:6,explicitZeros:5,nonzeroRows:1,unreportedRows:1,distinctGames:6,playerTeamHistoriesWithSix:1,missingValuesInferred:false});
 assert.equal(sparseEvidence(rows).find(x=>x.stat==='Defensive Interceptions').observedRows,0);
});
