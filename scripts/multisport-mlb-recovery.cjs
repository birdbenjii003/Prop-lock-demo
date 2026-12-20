'use strict';
// Bounded historical-only recovery for the missing MLB integration source.
const assert=require('node:assert/strict');
const {schedule}=require('./mlb-history-foundation.cjs');
const {collect}=require('./mlb-coverage-collector.cjs');
const {readCache,writeCache}=require('./mlb-history-cache.cjs');
const TEAM=147,TARGET=22,MAX_REQUESTS=23;
const SCHEDULE='schedule?sportId=1&startDate=2026-08-01&endDate=2026-09-07&gameType=R';
function select(games){
 const target=games.filter(g=>g.home===TEAM||g.away===TEAM).sort((a,b)=>a.date.localeCompare(b.date)||a.gameId-b.gameId).slice(0,TARGET);
 assert.equal(target.length,TARGET,'Insufficient observed target-team schedule');
 return target;
}
async function recover(file,{fetcher=fetch}={}){
 let requests=0;
 async function get(endpoint){
  if(requests>=MAX_REQUESTS)throw Error('Historical request budget exceeded');
  requests++;
  const r=await fetcher('https://statsapi.mlb.com/api/v1/'+endpoint,{redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('MLB HTTP '+r.status);
  const reader=r.body.getReader(),parts=[];let bytes=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4000000)throw Error('Response limit exceeded');parts.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
 }
 const cache=readCache(file),before=cache.size;
 const offline=()=>{throw Error('Unexpected provider request during cache replay');};
 // Revalidate already-retained complete collection before deciding to acquire.
 const prior=await collect([...cache.values()].map(e=>e.game),{cache,limit:0,load:offline});
 assert.equal(prior.missing.length,0,'Retained MLB game rejected; inspect before replacing cache');
 const covered=prior.rows.filter(r=>r.team===String(TEAM)),teamGames=new Set(covered.map(r=>r.gameId));
 if(teamGames.size<TARGET){
  const target=select(schedule(await get(SCHEDULE)));
  const x=await collect(target,{cache,limit:TARGET,load:g=>get('game/'+g.gameId+'/boxscore')});
  assert.equal(x.failures.length,0,JSON.stringify(x.failures));assert.equal(x.completed.length,TARGET,'Target game collection incomplete');
 }
 writeCache(file,cache);
 const restored=readCache(file),all=await collect([...restored.values()].map(e=>e.game),{cache:restored,limit:0,load:offline});
 assert.equal(all.requests,0);assert.equal(all.missing.length,0);assert.equal(all.completed.length,restored.size);
 const depth={BATTER:new Map(),PITCHER:new Map()};
 for(const r of all.rows.filter(r=>r.team===String(TEAM))){const a=depth[r.role];a.set(r.playerKey,(a.get(r.playerKey)??0)+1);}
 assert.ok([...depth.BATTER.values()].some(n=>n>=10),'Insufficient batter history');
 assert.ok([...depth.PITCHER.values()].some(n=>n>=5),'Insufficient pitcher history');
 return {status:'BOUNDED_MLB_HISTORY_RECOVERED',team:TEAM,target:TARGET,requests,cacheBefore:before,cacheAfter:restored.size,games:all.completed.length,rows:all.rows.length,teamsCovered:all.teamsCovered,withheld:all.withheld.length,roleDepth:Object.fromEntries(Object.entries(depth).map(([role,counts])=>[role,{five:[...counts.values()].filter(n=>n>=5).length,ten:[...counts.values()].filter(n=>n>=10).length}])),completeSeasonVerified:false};
}
if(require.main===module)recover(process.env.MLB_RETAINED_FILE||'.mlb-cache/history.json').then(x=>console.log('MULTISPORT_MLB_RECOVERY',JSON.stringify(x))).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={select,recover,TARGET,MAX_REQUESTS};
