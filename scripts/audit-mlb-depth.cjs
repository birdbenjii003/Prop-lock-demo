'use strict';
const assert=require('node:assert/strict');
const {schedule}=require('./mlb-history-foundation.cjs');
const {collect,TEAMS}=require('./mlb-coverage-collector.cjs');
const {readCache,writeCache}=require('./mlb-history-cache.cjs');
const {run,fields}=require('./mlb-research.cjs');
const {prepare}=require('./mlb-advanced-evidence.cjs');
const {normalize}=require('./mlb-history-foundation.cjs');
const {acquire}=require('./mlb-live-context.cjs');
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
 const feeds=[],enriched=new Map();
 const x=await collect(target,{cache,limit:Math.min(22,Math.max(0,512-before)),load:async g=>{
  const f=prepare(await get('game/'+g.gameId+'/feed/live','v1.1'),g);
  feeds.push(f.evidence);
  for(const r of f.rows)if(r.pitchingRole==='STARTER')enriched.set(r.gameId+':'+r.playerKey,r.throwsHand);
  return f.raw;
 }});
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
 const researchRows=league.rows.map(r=>r.pitchingRole==='STARTER'&&enriched.has(r.gameId+':'+r.playerKey)?{...r,throwsHand:enriched.get(r.gameId+':'+r.playerKey)}:r);
 const feedAudits=[];
 for(const f of feeds.filter(f=>league.completed.includes(f.gameId))){
  feedAudits.push({gameId:f.gameId,encounters:f.encounters.length,unmatched:f.unmatched,knownHands:f.encounters.filter(e=>e.pitchHand&&e.batSide).length,pitches:f.encounters.flatMap(e=>e.pitches).length,venueId:f.venueId,weather:f.weather});
 }
 assert.equal(feedAudits.length,x.requests);
 console.log('MLB_SHARED_FEED_AUDIT',JSON.stringify({games:feedAudits,requests,knownStarterHands:researchRows.filter(r=>r.pitchingRole==='STARTER'&&r.throwsHand).length}));
 const reconciliation=feeds.filter(f=>league.completed.includes(f.gameId)).flatMap(f=>f.reconciliation);
 const mismatchFields={},unknownEvents={};
 for(const r of reconciliation){for(const m of r.mismatches)mismatchFields[m.field]=(mismatchFields[m.field]||0)+1;for(const [k,v] of Object.entries(r.unknown))unknownEvents[k]=(unknownEvents[k]||0)+v;}
 console.log('MLB_ENCOUNTER_RECONCILIATION_AUDIT',JSON.stringify({checked:reconciliation.length,reconciled:reconciliation.filter(r=>r.status==='COUNTS_RECONCILED').length,withheld:reconciliation.filter(r=>r.status==='WITHHELD').length,mismatchFields,unknownEvents}));
 assert.equal(reconciliation.length,league.rows.filter(r=>r.role==='BATTER'&&feeds.some(f=>String(f.gameId)===r.gameId)).length);
 const samples=new Map();
 for(const r of league.rows){const k=r.playerKey+':'+r.role;const a=samples.get(k)||[];a.push(r);samples.set(k,a);}
 const cases=[];
 for(const role of ['BATTER','PITCHER']){
  const selected=[...samples.values()].filter(a=>a[0].role===role&&a.length>=5).sort((a,b)=>b.length-a.length).slice(0,2);
  for(const a of selected)for(const stat of fields[role]){
   const latest=a.slice().sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
   const x=run(researchRows,{feeds:feeds.filter(f=>league.completed.includes(f.gameId)),playerKey:latest.playerKey,role,pitchingRole:role==='PITCHER'?latest.pitchingRole:null,stat,line:role==='BATTER'?1.5:4.5,asOf:'2026-09-08',opponent:latest.opp});
   assert.ok(['OBSERVED_HISTORY','INSUFFICIENT_HISTORY'].includes(x.deepDive.status));assert.equal(x.projection_enabled,false);assert.equal(x.overProbability,null);
   assert.equal(x.deepDive.all.above+x.deepDive.all.below+x.deepDive.all.equal,x.deepDive.all.games);
   cases.push({playerKey:latest.playerKey,role,stat,pitchingRole:x.pitchingRole,handEvidence:x.handEvidence,advanced:x.advanced,history:x.deepDive.all.games,scenario:x.scenarios.status,trait:x.traitMatch.status,peerGames:x.traitMatch.sample?.games||0,baseball:x.baseball,flags:x.flags,missing:x.missing});
  }
 }
 assert.ok(cases.some(x=>x.role==='BATTER')&&cases.some(x=>x.role==='PITCHER'));
 const handCases=cases.filter(c=>c.role==='BATTER'&&c.advanced?.deepDive?.handRates);
 const uniqueHands=[...new Map(handCases.map(c=>[c.playerKey,c.advanced.deepDive.handRates])).values()];
 for(const h of uniqueHands)for(const v of Object.values(h.splits)){
  assert.ok(v.hits<=v.atBats&&v.atBats<=v.plateAppearances);
  if(v.battingAverage!==null){assert.ok(v.atBats>=20&&v.games>=5);assert.equal(v.battingAverage,v.hits/v.atBats);}
 }
 console.log('MLB_RECONCILED_HAND_AUDIT',JSON.stringify({players:uniqueHands.length,eligibleSplits:uniqueHands.flatMap(h=>Object.values(h.splits)).filter(v=>v.status==='OBSERVED_RATE').length,withheldSplits:uniqueHands.flatMap(h=>Object.values(h.splits)).filter(v=>v.status!=='OBSERVED_RATE').length,excludedGames:uniqueHands.reduce((n,h)=>n+h.excludedGames,0),unknownHands:uniqueHands.reduce((n,h)=>n+h.unknownHands,0)}));
 console.log('MLB_RESEARCH_AUDIT',JSON.stringify({cases,requests}));
 const current=await acquire({team:147,playerId:Number(cases.find(c=>c.role==='BATTER').playerKey.slice(4)),role:'BATTER',fetcher:async (...args)=>{if(++requests>25)throw Error('Request budget exceeded');return fetch(...args);}});
 console.log('MLB_CURRENT_CONTEXT_AUDIT',JSON.stringify({status:current.status,reason:current.reason||null,contextRequests:current.requests,totalRequests:requests}));
 assert.ok(current.requests>=1&&current.requests<=2);
 assert.ok(['NO_ELIGIBLE_UPCOMING_GAME','GAME_SELECTION_REQUIRED','PREGAME_IDENTITY_OR_STATUS_CONFLICT'].includes(current.reason)||current.status==='PREGAME_SOURCE_CONTEXT','Current source not accepted: '+current.reason);
 assert.ok(requests<=25);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
