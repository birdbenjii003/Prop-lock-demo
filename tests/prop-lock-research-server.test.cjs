'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {openRetainedBrain}=require('../scripts/prop-lock-retained-brain.cjs');
const {createResearchServer}=require('../scripts/prop-lock-research-server.cjs');
const rows=Array.from({length:10},(_,i)=>({playerId:'123',name:'Test Player',gameId:String(i+1),date:'2025-11-'+String(i+1).padStart(2,'0'),team:'ATL',opponent:'BOS',completed:true,minutes:30,points:20,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}));
test('private research server connects search and all four modes to retained Brain',async()=>{
 const session=await openRetainedBrain({sports:['NBA','NHL'],asOf:'2025-11-11'},{loader:async s=>s==='NBA'?{data:{rows},source:'TEST_FIXTURE'}:{reason:'TEST_SOURCE_MISSING'}});
 const server=createResearchServer(session);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url='http://127.0.0.1:'+server.address().port,post=async(p,x)=>fetch(url+'/api/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)});
  const page=await fetch(url);assert.equal(page.status,200);assert.match(await page.text(),/Player research/);assert.equal(page.headers.get('cache-control'),'no-store');assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  for(const p of ['/research.js','/research.css'])assert.equal((await fetch(url+p)).status,200);
  const info=await (await fetch(url+'/api/session')).json();assert.equal(info.coverage[1].status,'SOURCE_UNAVAILABLE');assert.equal(info.projection_enabled,false);
  const search=await (await post('search',{query:'Test',sport:'NBA'})).json();assert.equal(search.players.length,1);assert.equal(search.players[0].playerKey,'nba:123');
  const req={sport:'NBA',playerKey:'nba:123',stat:'Points',line:19.5,opponent:'BOS'};
  const full=await (await post('research',req)).json();assert.deepEqual(full,JSON.parse(JSON.stringify(session.research(req))));
  assert.equal(full.projection_enabled,false);assert.equal(full.report.line,19.5);
  for(const method of ['deepDive','scenarios','traitMatch']){
   const result=await (await post('method',{...req,method})).json();assert.deepEqual(result.detail,full.details[method]);assert.equal(result.projection_enabled,false);
  }
  assert.equal((await (await post('research',{...req,asOf:'2026-01-01'})).json()).reason,'SESSION_CUTOFF_IMMUTABLE');
  assert.equal((await fetch(url+'/api/search',{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:'{}'})).status,403);
  const spoof=await new Promise((resolve,reject)=>http.get(url,{headers:{Host:'example.com'}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject));assert.equal(spoof,403);
  assert.equal((await fetch(url+'/api/search',{method:'POST',headers:{'Content-Type':'application/json'},body:'x'})).status,400);
  assert.equal((await fetch(url+'/scripts/prop-lock-retained-brain.cjs')).status,404);
 }finally{await new Promise(r=>server.close(r));}
});
