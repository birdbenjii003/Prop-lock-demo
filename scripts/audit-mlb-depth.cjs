'use strict';
const assert=require('node:assert/strict');
const {schedule}=require('./mlb-history-foundation.cjs');
const {collect,TEAMS}=require('./mlb-coverage-collector.cjs');
const {readCache,writeCache}=require('./mlb-history-cache.cjs');
const {run,fields}=require('./mlb-research.cjs');
const {parse,starterHands}=require('./mlb-game-feed.cjs');
const {normalize}=require('./mlb-history-foundation.cjs');
let requests=0;
async function get(path,version='v1'){
 if(++requests>25)throw Error('Request budget exceeded');
 const res=await fetch('https://statsapi.mlb.com/api/'+version+'/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('MLB HTTP '+res.status);
 const reader=res.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>(version==='v1.1'?12000000:4000000))throw Error('Response limit exceeded');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
async function main(){
 const file=process.env.MLB_CACHE_FILE||'.mlb-cache/history.json';
 const games=schedule(await get('schedule?sportId=1&startDate=2026-08-01&endDate=2026-09-07&gameType=R'));
 const cache=readCache(file);
 const prior=await collect(games,{cache,limit:0,load:()=>{throw Error('Unexpected request');}});
 const remaining=new Set(prior.missing);
 const eligible=TEAMS.filter(t=>games.some(g=>remaining.has(g.gameId)&&(g.home===t||g.away===t)));
 // Complete the initial Yankees window, then deepen the least-covered eligible team.
 const team=eligible.includes(147)?147:eligible.sort((a,b)=>prior.teamGames[a]-prior.teamGames[b]||a-b)[0];
 const target=team===undefined?[]:games.filter(g=>g.home===team||g.away===team);
 assert.ok(team===undefined||target.length>=20,'Insufficient observed target-team games');
 const before=cache.size;
 const x=await collect(target,{cache,limit:Math.min(22,Math.max(0,512-before)),load:g=>get('game/'+g.gameId+'/boxscore')});
 writeCache(file,cache);
 const restored=readCache(file);
 const replay=await collect(target,{cache:restored,limit:0,load:()=>{throw Error('Unexpected request');}});
 assert.deepEqual(replay.completed.slice().sort(),x.completed.slice().sort());
 assert.deepEqual(replay.playerRoleDepth,x.playerRoleDepth);
 assert.equal(replay.requests,0);assert.equal(x.failures.length,0);
 const league=await collect(games,{cache:restored,limit:0,load:()=>{throw Error('Unexpected request');}});
 const depth={BATTER:{},PITCHER:{}},roles=new Map();
 for(const r of replay.rows.filter(r=>r.team===String(team))){const k=r.playerKey+':'+r.role;const v=roles.get(k)||{role:r.role,n:0};v.n++;roles.set(k,v);}
 for(const role of Object.keys(depth))for(const n of [5,10,20])depth[role][n]=[...roles.values()].filter(v=>v.role===role&&v.n>=n).length;
 console.log('MLB_DEPTH_AUDIT',JSON.stringify({team:team??null,leagueTeamsCovered:league.teamsCovered,leagueTeamGames:league.teamGames,leagueDepth:league.playerRoleDepth,leagueObservedGames:games.length,leagueCollected:league.completed.length,leagueMissing:league.missing.length,requests,cacheBefore:before,cacheAfter:restored.size,observedGames:target.length,collected:x.completed.length,missing:x.missing.length,restoredGames:replay.reused,depth,seasonCompletenessVerified:false}));
 if(team===147&&before===0){assert.ok(depth.BATTER[10]>0,'No batter with ten appearances');assert.ok(depth.PITCHER[5]>0,'No pitcher with five appearances');}
 assert.equal(league.completed.length,restored.size);
 const pitchers=league.rows.filter(r=>r.role==='PITCHER');
 const roleCounts={STARTER:0,RELIEVER:0,UNKNOWN:0};
 for(const r of pitchers)roleCounts[r.pitchingRole||'UNKNOWN']++;
 const starters=pitchers.filter(r=>r.pitchingRole==='STARTER');
 const starterKeys=starters.map(r=>r.gameId+':'+r.team);
 assert.equal(new Set(starterKeys).size,starterKeys.length,'Conflicting explicit starters');
 console.log('MLB_BASEBALL_CONTEXT_AUDIT',JSON.stringify({roleCounts,teamGameStarters:starterKeys.length,expectedTeamGames:league.completed.length*2,venueKnown:league.rows.filter(r=>['home','away'].includes(r.venueSide)).length,totalRows:league.rows.length}));
 console.log('MLB_HAND_SOURCE_AUDIT',JSON.stringify({starterHands:starters.reduce((o,r)=>(o[r.throwsHand||'UNKNOWN']=(o[r.throwsHand||'UNKNOWN']||0)+1,o),{})}));
 const feedAudits=[];
 for(const g of games.filter(g=>league.completed.includes(g.gameId)).slice(0,2)){
  const feed=await get('game/'+g.gameId+'/feed/live','v1.1');
  const evidence=parse(feed,g);
  const rows=league.rows.filter(r=>r.gameId===String(g.gameId));
  const hands=starterHands(evidence,rows);
  const batters=new Set(rows.filter(r=>r.role==='BATTER').map(r=>r.playerId+':'+r.team));
  const pitchersInBox=new Set(rows.filter(r=>r.role==='PITCHER').map(r=>r.playerId+':'+r.team));
  const matched=evidence.encounters.filter(e=>batters.has(e.batterId+':'+e.battingTeam)&&pitchersInBox.has(e.pitcherId+':'+e.pitchingTeam));
  const box=normalize(feed.liveData.boxscore,g);
  const key=r=>r.playerKey+':'+r.role;
  const expected=new Map(rows.map(r=>[key(r),r]));
  const comparable=box.rows.filter(r=>expected.has(key(r)));
  const conflicts=comparable.filter(r=>JSON.stringify(r.stats)!==JSON.stringify(expected.get(key(r)).stats)).length;
  feedAudits.push({gameId:g.gameId,encounters:evidence.encounters.length,matched:matched.length,knownHands:matched.filter(e=>e.pitchHand&&e.batSide).length,starterHands:hands.map(r=>r.throwsHand),pitchTypes:evidence.pitchTypes,typedPitches:matched.flatMap(e=>e.pitches).filter(p=>p.type).length,velocityPitches:matched.flatMap(e=>e.pitches).filter(p=>p.speed!==null).length,venueId:evidence.venueId,weather:evidence.weather,boxRows:box.rows.length,boxComparable:comparable.length,boxConflicts:conflicts,withheld:evidence.withheld});
  assert.ok(matched.length>0,'No matched encounters');
  assert.equal(conflicts,0,'Game feed box score conflicts');
 }
 assert.equal(feedAudits.length,2);
 console.log('MLB_GAME_FEED_AUDIT',JSON.stringify({games:feedAudits,requests}));
 const samples=new Map();
 for(const r of league.rows){const k=r.playerKey+':'+r.role;const a=samples.get(k)||[];a.push(r);samples.set(k,a);}
 const cases=[];
 for(const role of ['BATTER','PITCHER']){
  const selected=[...samples.values()].filter(a=>a[0].role===role&&a.length>=5).sort((a,b)=>b.length-a.length).slice(0,2);
  for(const a of selected)for(const stat of fields[role]){
   const latest=a.slice().sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
   const x=run(league.rows,{playerKey:latest.playerKey,role,pitchingRole:role==='PITCHER'?latest.pitchingRole:null,stat,line:role==='BATTER'?1.5:4.5,asOf:'2026-09-08',opponent:latest.opp});
   assert.ok(['OBSERVED_HISTORY','INSUFFICIENT_HISTORY'].includes(x.deepDive.status));assert.equal(x.projection_enabled,false);assert.equal(x.overProbability,null);
   assert.equal(x.deepDive.all.above+x.deepDive.all.below+x.deepDive.all.equal,x.deepDive.all.games);
   cases.push({playerKey:latest.playerKey,role,stat,pitchingRole:x.pitchingRole,handEvidence:x.handEvidence,history:x.deepDive.all.games,scenario:x.scenarios.status,trait:x.traitMatch.status,peerGames:x.traitMatch.sample?.games||0,baseball:x.baseball,flags:x.flags,missing:x.missing});
  }
 }
 assert.ok(cases.some(x=>x.role==='BATTER')&&cases.some(x=>x.role==='PITCHER'));
 console.log('MLB_RESEARCH_AUDIT',JSON.stringify({cases,requests}));
 assert.ok(requests<=25);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
