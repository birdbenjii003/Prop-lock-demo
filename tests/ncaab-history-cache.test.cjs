'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {batch,select,selectExtended,selectOpponentLinked,selectDenseLinked,DATES,EXTENDED_DATES,DENSE_DATES}=require('../scripts/ncaab-history-cache.cjs');
const dates=['2025-11-10','2025-11-11'],now=Date.parse('2025-11-15T00:00:00Z');
const status={type:{name:'STATUS_FINAL',completed:true},period:2};
const keys=['minutes','fieldGoalsMade-fieldGoalsAttempted','threePointFieldGoalsMade-threePointFieldGoalsAttempted','freeThrowsMade-freeThrowsAttempted','points','rebounds','assists','steals','blocks','turnovers'];
const events=[],boxes=new Map();
for(const [i,date] of dates.entries()){
 const id=String(401+i),start=date+'T23:00:00Z',competitors=[{homeAway:'home',team:{id:'2001'},linescores:[{displayValue:'30'},{displayValue:'35'}]},{homeAway:'away',team:{id:'2002'},linescores:[{displayValue:'25'},{displayValue:'30'}]}];
 const event={id,date:start,status,competitions:[{id,date:start,status,competitors}]};events.push(event);
 boxes.set(id,{header:{id,competitions:event.competitions},boxscore:{players:['2001','2002'].map((team,j)=>({team:{id:team},statistics:[{keys,athletes:Array.from({length:5},(_,k)=>({athlete:{id:String(j*10+k+1),displayName:'Fixture '+k},didNotPlay:false,stats:['32','4-9','2-4','1-2','11','4','3','1','0','2']}))}]}))}});
}
test('selection stable across input order and duplicates rejected',()=>{const games=events.map(e=>({id:e.id,date:e.date.slice(0,10),home:'2001',away:'2002'}));assert.deepEqual(select(games,2),select([...games].reverse(),2));assert.throws(()=>select([...games,games[0]],2));});
test('bounded collection resumes cached schedule and box scores; offline never requests',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ncaab-cache-')),calls=[];
 const fetcher=async url=>{calls.push(url);const u=new URL(url);const raw=u.pathname.endsWith('/scoreboard')?{events:events.filter(e=>e.date.slice(0,10).replaceAll('-','')===u.searchParams.get('dates'))}:boxes.get(u.searchParams.get('event'));return new Response(JSON.stringify(raw),{status:200});};
 const options={dir,dates,target:2,now,fetcher,pause:async()=>{}};
 try{
  const first=await batch({...options,budget:3});assert.equal(first.report.status,'BATCH_INCOMPLETE');assert.equal(first.report.requests,3);assert.equal(first.report.completed,1);
  const second=await batch({...options,budget:3});assert.equal(second.report.status,'BOUNDED_HISTORY_READY');assert.equal(second.report.requests,1);assert.equal(second.report.reused,3);assert.equal(second.report.rows,20);assert.equal(second.report.statTypes,11);
  const offline=await batch({...options,offline:true,fetcher:async()=>{throw Error('No network');}});assert.equal(offline.report.requests,0);assert.equal(offline.report.reused,4);assert.deepEqual(offline.rows,second.rows);assert.equal(calls.length,4);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('rate limit blocks immediately without retry',async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ncaab-limit-'));let calls=0;try{const result=await batch({dir,dates,target:2,now,fetcher:async()=>{calls++;return new Response('',{status:429});},pause:async()=>{}});assert.equal(calls,1);assert.equal(result.report.status,'BLOCKED');assert.equal(result.report.blocker.reason,'HTTP_429');}finally{fs.rmSync(dir,{recursive:true,force:true});}});

test('192-game plan preserves all original 96 games and extends dates deterministically',()=>{
 const games=[];for(let i=0;i<EXTENDED_DATES.length;i++)for(let j=0;j<8;j++)games.push({id:String(1000+i*8+j),date:EXTENDED_DATES[i],home:String(100+j),away:String(200+(i+j)%16)});
 const base=select(games.filter(g=>DATES.includes(g.date)),96),extended=selectExtended(games);
 assert.equal(base.games.length,96);assert.equal(extended.games.length,192);
 assert.deepEqual(extended.anchors,base.anchors);
 const ids=new Set(extended.games.map(g=>g.id));assert.equal(ids.size,192);assert.ok(base.games.every(g=>ids.has(g.id)));
 assert.deepEqual(extended,selectExtended([...games].reverse()));
});

test('opponent-linked selection preserves cache and adds complete pre-cutoff evidence packages',()=>{
 const games=[];for(let i=0;i<EXTENDED_DATES.length;i++)for(let j=0;j<8;j++)games.push({id:String(1000+i*8+j),date:EXTENDED_DATES[i],home:String(100+j),away:String(200+(i+j)%16)});
 const base=selectExtended(games),plan=selectOpponentLinked(games),byId=new Map(games.map(g=>[g.id,g])),selected=new Set(plan.games.map(g=>g.id));
 assert.ok(plan.contexts.length>0);assert.ok(plan.games.length<=320);assert.ok(base.games.every(g=>selected.has(g.id)));assert.deepEqual(plan,selectOpponentLinked([...games].reverse()));
 for(const c of plan.contexts){assert.ok(selected.has(c.gameId));assert.ok(c.exposureGames.length>=5);for(const e of c.exposureGames){assert.ok(e.date<c.date&&selected.has(e.gameId));assert.ok(e.baselineGames.length>=5);for(const id of e.baselineGames){const g=byId.get(id);assert.ok(selected.has(id)&&g.date<e.date&&(g.home===e.peerTeam||g.away===e.peerTeam));}}}
});

test('dense plan keeps all selected linked games and selects later pre-cutoff exposure histories',()=>{
 const games=[];for(let i=0;i<DENSE_DATES.length;i++)for(let j=0;j<8;j++)games.push({id:String(1000+i*8+j),date:DENSE_DATES[i],home:String(100+j),away:String(200+(i+j)%16)});
 const old=selectOpponentLinked(games.filter(g=>EXTENDED_DATES.includes(g.date))),plan=selectDenseLinked(games),ids=new Set(plan.games.map(g=>g.id)),byId=new Map(games.map(g=>[g.id,g]));
 assert.ok(plan.denseContexts>0&&plan.denseContexts<=2);assert.ok(plan.games.length<=448);assert.ok(old.games.every(g=>ids.has(g.id)));assert.deepEqual(plan,selectDenseLinked([...games].reverse()));
 for(const c of plan.contexts.slice(old.contexts.length)){assert.ok(c.date>EXTENDED_DATES.at(-1)&&ids.has(c.gameId));assert.ok(c.exposureGames.length>=12);for(const e of c.exposureGames){assert.ok(e.date<c.date&&ids.has(e.gameId));assert.ok(e.baselineGames.length>=5);for(const id of e.baselineGames){const g=byId.get(id);assert.ok(ids.has(id)&&g.date<e.date&&(g.home===e.peerTeam||g.away===e.peerTeam));}}}
});

test('coverage expansion preserves all base games and adds only chronological linked context or depth games',()=>{
 const {expandCoverage}=require('../scripts/ncaab-coverage-expansion.cjs');
 const all=[];for(let i=0;i<30;i++)for(let j=0;j<6;j++)all.push({id:String(7000+i*6+j),date:DENSE_DATES[i],home:String(100+j),away:String(200+(i+j)%12)});
 const base={games:all.filter((g,i)=>i%3!==0).slice(0,80),anchors:['100'],contexts:[],denseContexts:1};
 const x=expandCoverage(all,base,110);assert.equal(x.games.length,110);assert.equal(x.addedGames,30);
 const ids=new Set(x.games.map(g=>g.id));assert.equal(ids.size,110);assert.ok(base.games.every(g=>ids.has(g.id)));
 const byId=new Map(all.map(g=>[g.id,g]));for(const ctx of x.contexts)for(const ex of ctx.exposureGames){assert.ok(ids.has(ex.gameId));assert.ok(ex.date<ctx.date);assert.equal(ex.baselineGames.length,5);assert.ok(ex.baselineGames.every(id=>ids.has(id)&&byId.get(id).date<ex.date));}
 assert.deepEqual(expandCoverage([...all].reverse(),base,110),x);
});
