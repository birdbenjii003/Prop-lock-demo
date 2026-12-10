'use strict';
const assert=require('node:assert/strict');
const {schedule}=require('./mlb-history-foundation.cjs');
const {collect}=require('./mlb-coverage-collector.cjs');
const {readCache,writeCache}=require('./mlb-history-cache.cjs');
let requests=0;
async function get(path){
 if(++requests>25)throw Error('Request budget exceeded');
 const res=await fetch('https://statsapi.mlb.com/api/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('MLB HTTP '+res.status);
 const reader=res.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Response limit exceeded');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
async function main(){
 const file=process.env.MLB_CACHE_FILE||'.mlb-cache/history.json';
 const games=schedule(await get('schedule?sportId=1&startDate=2026-08-01&endDate=2026-09-07&gameType=R'));
 // Concentrate first on a contiguous observed team schedule, then expand.
 const target=games.filter(g=>g.home===147||g.away===147);
 assert.ok(target.length>=20,'Insufficient observed target-team games');
 const cache=readCache(file);
 const before=cache.size;
 const x=await collect(target,{cache,limit:Math.min(24,Math.max(0,512-before)),load:g=>get('game/'+g.gameId+'/boxscore')});
 writeCache(file,cache);
 const restored=readCache(file);
 const replay=await collect(target,{cache:restored,limit:0,load:()=>{throw Error('Unexpected request');}});
 assert.deepEqual(replay.completed.slice().sort(),x.completed.slice().sort());
 assert.deepEqual(replay.playerRoleDepth,x.playerRoleDepth);
 assert.equal(replay.requests,0);assert.equal(x.failures.length,0);
 const depth={BATTER:{},PITCHER:{}},roles=new Map();
 for(const r of replay.rows.filter(r=>r.team==='147')){const k=r.playerKey+':'+r.role;const v=roles.get(k)||{role:r.role,n:0};v.n++;roles.set(k,v);}
 for(const role of Object.keys(depth))for(const n of [5,10,20])depth[role][n]=[...roles.values()].filter(v=>v.role===role&&v.n>=n).length;
 console.log('MLB_DEPTH_AUDIT',JSON.stringify({requests,cacheBefore:before,cacheAfter:restored.size,observedGames:target.length,collected:x.completed.length,missing:x.missing.length,restoredGames:replay.reused,depth,seasonCompletenessVerified:false}));
 assert.ok(depth.BATTER[10]>0,'No batter with ten appearances');
 assert.ok(depth.PITCHER[5]>0,'No pitcher with five appearances');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
