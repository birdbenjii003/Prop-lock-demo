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

test('batch endpoint preserves mixed-sport research, deduplication and unavailable rows',async()=>{
 const nfl={data:{profiles:[{source:'imported',sport:'NFL',name:'Test Runner',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))}]},cut:{nflThrough:{season:2025,week:10}},source:'NFL_FIXTURE'};
 const session=await openRetainedBrain({sports:['NBA','NFL','NHL'],asOf:'2025-11-11',nflThrough:{season:2025,week:10}},{loader:async s=>s==='NBA'?{data:{rows},source:'TEST_FIXTURE'}:s==='NFL'?nfl:{reason:'TEST_SOURCE_MISSING'}});
 const server=createResearchServer(session);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url='http://127.0.0.1:'+server.address().port,post=async(x,headers={})=>fetch(url+'/api/scan',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(x)});
  const nba={sport:'NBA',playerKey:'nba:123',stat:'Points',line:19.5,opponent:'BOS'},football={sport:'NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',line:50.5,opponent:'DET'};
  const batch={candidates:[{id:'a',...nba},{id:'b',...football},{id:'c',...nba},{id:'d',sport:'NHL',playerKey:'nhl:1',stat:'goals',role:'SKATER',line:.5}]};
  const response=await post(batch);assert.equal(response.status,200);const r=await response.json();
  assert.deepEqual(r,JSON.parse(JSON.stringify(session.scan(batch))));assert.equal(r.status,'PARTIAL_SCAN');assert.equal(r.counts.unavailable,1);assert.equal(r.counts.uniqueResearchExecutions,3);assert.equal(r.rows[0].researchIndex,r.rows[2].researchIndex);assert.equal(r.rows[1].sport,'NFL');assert.equal(r.rows[3].status,'UNAVAILABLE');
  assert.equal(r.projection_enabled,false);assert.equal(r.calibrationVerified,false);assert.equal(r.marketLineVerified,false);
  assert.equal((await (await post({...batch,asOf:'2025-11-12'})).json()).reason,'SESSION_CUTOFF_IMMUTABLE');
  assert.equal((await (await post({candidates:[]})).json()).reason,'INVALID_BATCH_SIZE');
  assert.equal((await post(batch,{Origin:'https://example.com'})).status,403);
 }finally{await new Promise(r=>server.close(r));}
});

test('market CSV import uses exact historical identity, canonical stat and unverified provenance',async()=>{
 const {importMarkets,parseCsv}=require('../scripts/prop-lock-market-import.cjs');
 const nfl={data:{profiles:[{source:'imported',sport:'NFL',name:'Test Runner',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))}]},cut:{nflThrough:{season:2025,week:10}},source:'NFL_FIXTURE'};
 const session=await openRetainedBrain({sports:['NBA','NFL','NHL'],asOf:'2025-11-11',nflThrough:{season:2025,week:10}},{loader:async s=>s==='NBA'?{data:{rows},source:'TEST_FIXTURE'}:s==='NFL'?nfl:{reason:'TEST_SOURCE_MISSING'}});
 const head='sport,player,stat,line,role,opponent';
 const csv=[head,'NBA,"Test Player",points,19.5,,BOS','NFL,Test Runner,Rushing Yards,50.5,,DET','NBA,nba:123,Points,19.5,,BOS','NBA,Test,Points,19.5,,BOS','NBA,Test Player,invalid,5.5,,','NHL,Missing Player,goals,.5,SKATER,8','MLB,Missing Player,hits,.5,,'].join('\r\n');
 const input={csv,source:'TEST_ONLY',observedAt:'2025-11-10T00:00:00Z'};
 const r=importMarkets(session,input,{now:Date.parse('2025-11-11T00:00:00Z')});
 assert.equal(r.status,'IMPORTED_HISTORICAL_RESEARCH');assert.equal(r.capture.timing,'STALE_SUPPLIED_SNAPSHOT');assert.equal(r.capture.verified,false);
 assert.equal(r.counts.submitted,7);assert.equal(r.counts.researchCompleted,3);assert.equal(r.counts.withheld,4);assert.equal(r.counts.uniqueResearchExecutions,2);
 assert.equal(r.rows[0].playerKey,'nba:123');assert.equal(r.rows[0].stat,'Points');assert.equal(r.rows[0].researchIndex,r.rows[2].researchIndex);assert.equal(r.rows[3].reason,'EXACT_PLAYER_NOT_FOUND');assert.equal(r.rows[4].reason,'UNSUPPORTED_OR_AMBIGUOUS_STAT');assert.equal(r.rows[5].reason,'HISTORICAL_SOURCE_UNAVAILABLE');assert.equal(r.rows[6].reason,'ROLE_REQUIRED_OR_NOT_APPLICABLE');
 assert.equal(r.projection_enabled,false);assert.equal(r.marketLineVerified,false);assert.equal(r.liveFeedConnected,false);
 assert.deepEqual(parseCsv('a,"b,c","d""e"'),[['a','b,c','d"e']]);assert.throws(()=>parseCsv('a,"broken'));assert.throws(()=>parseCsv('a,"closed"bad'));
 assert.equal(importMarkets(session,{...input,observedAt:'2099-01-01T00:00:00Z'}).reason,'INVALID_OR_FUTURE_OBSERVATION_TIME');
 assert.equal(importMarkets(session,{...input,csv:[head,...Array(21).fill('NBA,Test Player,Points,20,,')].join('\n')}).reason,'IMPORT_ROW_LIMIT');
 assert.equal(importMarkets(session,{...input,asOf:'2025-11-12'}).reason,'INVALID_MARKET_IMPORT');
 const ambiguous={search:()=>({status:'HISTORICAL_PLAYER_SEARCH',totalMatches:2,players:[{sport:'NBA',name:'Test Player',playerKey:'nba:123'},{sport:'NBA',name:'Test Player',playerKey:'nba:456'}]}),scan:()=>{throw Error('MUST_NOT_SCAN');}};
 assert.equal(importMarkets(ambiguous,{csv:head+'\nNBA,Test Player,Points,20,,',source:'TEST'}).rows[0].reason,'AMBIGUOUS_PLAYER_IDENTITY');
 const server=createResearchServer(session);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const url='http://127.0.0.1:'+server.address().port,post=async(headers={})=>fetch(url+'/api/market-import',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(input)});
 const res=await post();assert.equal(res.status,200);const actual=await res.json();assert.deepEqual(actual,JSON.parse(JSON.stringify(importMarkets(session,input))));assert.equal((await post({Origin:'https://example.com'})).status,403);
 }finally{await new Promise(r=>server.close(r));}
});

test('provider identity review keeps names provisional and withholds unsupported rows',async()=>{
 const {reviewProviderSnapshot}=require('../scripts/prop-lock-provider-identity.cjs');
 const session=await openRetainedBrain({sports:['NBA'],asOf:'2025-11-11'},{loader:async()=>({data:{rows},source:'FIXTURE'})});
 const market={sport:'NBA',playerName:'Test Player',providerPlayerId:'TEST_PLAYER_NBA',providerTeamId:'TEST_HOME',providerOpponentId:'TEST_AWAY',stat:'Points',role:null,line:20,bookmaker:'draftkings'};
 const snap={status:'PROVIDER_SNAPSHOT_UNVERIFIED',markets:[market,{...market,bookmaker:'fanduel'},{...market,stat:'Unknown'},{...market,playerName:'Test'},{...market,providerOpponentId:'TEST_HOME'}]};
 const r=reviewProviderSnapshot(session,snap);assert.deepEqual(r.identityReview,{reviewed:5,historicalCandidates:2,verified:0,withheld:3,uniqueHistoricalSearches:2});
 assert.equal(r.markets[0].historicalIdentity.playerKey,'nba:123');assert.equal(r.markets[0].historicalIdentity.latestObservedTeam,'ATL');assert.equal(r.markets[0].historicalIdentity.reason,'AUTHORITATIVE_CROSSWALK_REQUIRED');
 assert.equal(r.markets[2].historicalIdentity.reason,'UNSUPPORTED_OR_AMBIGUOUS_STAT');assert.equal(r.markets[3].historicalIdentity.reason,'EXACT_PLAYER_NOT_FOUND');assert.equal(r.markets[4].historicalIdentity.reason,'INVALID_PROVIDER_IDENTITY');
 for(const m of r.markets){assert.equal(m.marketLineVerified,false);assert.equal(m.identityMappingVerified,false);assert.equal(m.upcomingMatchupVerified,false);}
 const p={sport:'NBA',playerKey:'nba:1',name:'Test Player',statOptions:[{stat:'Points',role:null}]};
 for(const [players,totalMatches,reason] of [[[p,{...p,playerKey:'nba:2'}],2,'AMBIGUOUS_PLAYER_IDENTITY'],[[p],2,'INCOMPLETE_PLAYER_SEARCH']]){
  const x=reviewProviderSnapshot({search:()=>({status:'HISTORICAL_PLAYER_SEARCH',players,totalMatches})},{...snap,markets:[market]});assert.equal(x.markets[0].historicalIdentity.reason,reason);
 }
 const server=createResearchServer(session,{marketSource:{enabled:()=>true,snapshot:async()=>snap}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/provider-markets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sport:'NBA',bookmaker:'draftkings'})});assert.deepEqual(await response.json(),r);}finally{await new Promise(r=>server.close(r));}
});

test('provider review supports six league scopes and rejects role or sport mismatches',()=>{
 const {reviewProviderSnapshot}=require('../scripts/prop-lock-provider-identity.cjs');
 for(const [sport,stat,role] of [['NFL','Passing Yards',null],['NBA','Points',null],['MLB','strikeouts','PITCHER'],['NHL','saves','GOALIE'],['NCAAB','Points',null],['NCAAF','Rushing Yards',null]]){
  const market={sport,playerName:'Player Example',providerPlayerId:'PROVIDER_PLAYER',providerTeamId:'A',providerOpponentId:'B',stat,role,line:10.5};
  const player={sport,name:'Player Example',playerKey:sport.toLowerCase()+':123',latestObservedTeam:'HISTORICAL_TEAM',statOptions:[{stat,role}]};
  const session={search:()=>({status:'HISTORICAL_PLAYER_SEARCH',totalMatches:1,players:[player]})};
  const review=reviewProviderSnapshot(session,{status:'PROVIDER_SNAPSHOT_UNVERIFIED',markets:[market,{...market,role:role===null?'PITCHER':null}]});
  assert.equal(review.markets[0].historicalIdentity.status,'HISTORICAL_CANDIDATE_ONLY');assert.equal(review.markets[1].historicalIdentity.reason,'UNSUPPORTED_OR_AMBIGUOUS_STAT');
  const wrongSport=reviewProviderSnapshot({search:()=>({status:'HISTORICAL_PLAYER_SEARCH',totalMatches:1,players:[{...player,sport:'OTHER'}]})},{status:'PROVIDER_SNAPSHOT_UNVERIFIED',markets:[market]});
  assert.equal(wrongSport.markets[0].historicalIdentity.reason,'EXACT_PLAYER_NOT_FOUND');
 }
});

test('private reviewed crosswalk checks aliases, scope, expiry and historical identity conflicts',()=>{
 const {compileCrosswalk,loadCrosswalk}=require('../scripts/prop-lock-identity-crosswalk.cjs');
 const {reviewProviderSnapshot}=require('../scripts/prop-lock-provider-identity.cjs');
 const t=Date.parse('2026-12-21T13:00:00Z');
 const entry=(kind,providerId,canonicalId,aliases=[])=>({sport:'NBA',kind,providerId,canonicalId,aliases,providerEvidence:'Provider fixture reference',canonicalEvidence:'Independent fixture reference',reviewedAt:'2026-12-20',validThrough:'2026-12-22'});
 const entries=[entry('player','P','nba:123',['OLD_P']),entry('team','A','ATL'),entry('team','B','BOS')];
 const manifest={version:1,entries};const crosswalk=compileCrosswalk(manifest);
 assert.equal(crosswalk.status,'OPERATOR_MAPPING_LOADED');
 assert.equal(crosswalk.resolve('NBA','player','OLD_P','2026-12-21').canonicalId,'nba:123');
 assert.equal(crosswalk.resolve('NFL','player','OLD_P','2026-12-21').status,'MAPPING_MISSING');
 assert.equal(crosswalk.resolve('NBA','team','OLD_P','2026-12-21').status,'MAPPING_MISSING');
 assert.equal(crosswalk.resolve('NBA','player','P','2026-12-23').status,'MAPPING_OUTSIDE_REVIEW_WINDOW');
 assert.equal(compileCrosswalk({version:1,entries:[...entries,entry('player','P2','nba:123')]}).status,'AMBIGUOUS_CROSSWALK');
 assert.equal(compileCrosswalk({version:1,entries:[...entries,entry('player','P2','nba:456',['OLD_P'])]}).status,'AMBIGUOUS_CROSSWALK');
 assert.equal(compileCrosswalk({version:1,entries:[{...entries[0],canonicalEvidence:'Provider fixture reference'}]}).status,'INVALID_CROSSWALK');
 assert.equal(loadCrosswalk('/nonexistent-crosswalk-fixture.json').status,'INVALID_CROSSWALK');
 const p={sport:'NBA',playerKey:'nba:123',name:'Test Player',latestObservedTeam:'ATL',statOptions:[{stat:'Points',role:null}]};
 const session={search:()=>({status:'HISTORICAL_PLAYER_SEARCH',totalMatches:1,players:[p]})};
 const market={sport:'NBA',playerName:p.name,providerPlayerId:'OLD_P',providerTeamId:'A',providerOpponentId:'B',stat:'Points',role:null,line:20};
 const check=(registry,m=market,now=t)=>reviewProviderSnapshot(session,{status:'PROVIDER_SNAPSHOT_UNVERIFIED',markets:[m]},{crosswalk:registry,now}).markets[0];
 const ok=check(crosswalk);assert.equal(ok.historicalIdentity.reason,'OPERATOR_CROSSWALK_CONSISTENT_UNVERIFIED');assert.equal(ok.historicalIdentity.mappedOpponent,'BOS');assert.equal(ok.marketLineVerified,false);assert.equal(ok.identityMappingVerified,false);assert.equal(ok.upcomingMatchupVerified,false);assert.equal(ok.historicalIdentity.currentRosterVerified,false);
 assert.equal(check(crosswalk,{...market,providerOpponentId:'UNKNOWN'}).historicalIdentity.reason,'AUTHORITATIVE_CROSSWALK_REQUIRED');
 assert.equal(check(crosswalk,{...market,providerTeamId:'B',providerOpponentId:'A'}).historicalIdentity.reason,'HISTORICAL_TEAM_CROSSWALK_CONFLICT');
 assert.equal(check(crosswalk,market,t+3*86400000).historicalIdentity.reason,'CROSSWALK_REVIEW_EXPIRED_OR_FUTURE');
 const wrong=compileCrosswalk({version:1,entries:[{...entries[0],canonicalId:'nba:456'},...entries.slice(1)]});assert.equal(check(wrong).historicalIdentity.reason,'PLAYER_CROSSWALK_CONFLICT');
 assert.equal(check(compileCrosswalk({version:1,entries:[...entries,entries[0]]})).historicalIdentity.status,'WITHHELD');
 assert.doesNotMatch(JSON.stringify(ok),/Provider fixture reference|Independent fixture reference/);
});

test('snapshot research uses server-held lines and opponent, without new provider requests; rejects tampering and expired evidence',async()=>{
 const session=await openRetainedBrain({sports:['NBA'],asOf:'2025-11-11'},{loader:async()=>({data:{rows},source:'FIXTURE'})});
 let now=Date.parse('2025-11-11T12:00:00Z'),calls=0;
 const iso=x=>new Date(x).toISOString(),start=iso(now+3600000),observed=iso(now-60000),fetched=iso(now);
 const market={sport:'NBA',playerName:'Test Player',providerPlayerId:'P',providerTeamId:'A',providerOpponentId:'B',providerHomeId:'A',providerAwayId:'B',providerHomeName:'Atlanta Hawks',providerAwayName:'Boston Celtics',eventId:'E',startsAt:start,observedAt:observed,stat:'Points',role:null,line:19.5,bookmaker:'draftkings'};
 const snap={status:'PROVIDER_SNAPSHOT_UNVERIFIED',capturedAt:fetched,markets:[market,{...market,line:20.5},{...market,line:21.5},{...market,line:22.5,providerTeamId:'B',providerOpponentId:'A'}]};
 const server=createResearchServer(session,{clock:()=>now,marketSource:{enabled:()=>true,snapshot:async()=>{calls++;return snap;}},scheduleSource:{enabled:()=>true,match:async()=>({status:'INDEPENDENT_SCHEDULE_MATCH',source:'ESPN',sport:'NBA',espnHomeCode:'ATL',espnAwayCode:'BOS',startsAt:start,fetchedAt:fetched})},rosterSource:{check:async s=>({...s,rosterFetchedAt:fetched,rosterReview:{status:'ROSTER_COMPARISON_COMPLETE'},markets:s.markets.map(m=>({...m,rosterEvidence:{status:'ROSTER_ID_AND_NAME_CORROBORATED'}}))})},availabilitySource:{check:async s=>({...s,markets:s.markets.map((m,i)=>({...m,availabilityEvidence:i===2?{status:'REPORTED_CONCERN_REVIEW_ONLY',designation:'OUT'}:{status:'UNKNOWN'}}))})}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url='http://127.0.0.1:'+server.address().port,post=async(p,x)=>(await fetch(url+'/api/'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)})).json();
  const capture=await post('provider-markets',{});assert.equal(capture.researchEligible,2);assert.ok(capture.researchSnapshotId);
  const input={snapshotId:capture.researchSnapshotId};
  assert.equal((await post('provider-research',{...input,line:1})).reason,'CURRENT_SNAPSHOT_ID_REQUIRED');
  assert.equal((await post('provider-research',{snapshotId:'fake'})).reason,'CURRENT_SNAPSHOT_ID_REQUIRED');
  const r=await post('provider-research',input);
  assert.equal(r.status,'PROVIDER_HISTORICAL_RESEARCH');assert.deepEqual(r.counts,{submitted:4,withheld:2,researchCompleted:2});
  assert.equal(r.rows[0].opponent,'BOS');assert.equal(r.researches[0].selection.opponent,'BOS');assert.equal(r.researches[0].selection.line,19.5);
  for(const key of ['deepDive','scenarios','traitMatch'])assert.ok(r.researches[0].result.report.methods[key]);
  assert.equal(r.rows[2].reason,'REPORTED_AVAILABILITY_CONCERN');assert.equal(r.rows[3].reason,'HISTORICAL_TEAM_OR_MAPPING_CONFLICT');
  for(const key of ['marketLineVerified','upcomingMatchupVerified','projection_enabled','calibrationVerified','currentRosterVerified','upcomingAvailabilityVerified'])assert.equal(r[key],false);
  assert.equal(calls,1);assert.equal((await post('provider-research',input)).counts.researchCompleted,2);assert.equal(calls,1);
  const second=await post('provider-markets',{});assert.notEqual(second.researchSnapshotId,input.snapshotId);assert.equal((await post('provider-research',input)).reason,'CURRENT_SNAPSHOT_ID_REQUIRED');
  now+=600000;assert.equal((await post('provider-research',{snapshotId:second.researchSnapshotId})).reason,'FRESH_CORROBORATED_SNAPSHOT_REQUIRED');assert.equal(calls,2);
 }finally{await new Promise(r=>server.close(r));}
});
