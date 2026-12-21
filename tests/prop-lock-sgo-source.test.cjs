'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createMarketSource,extract,usageGate}=require('../scripts/prop-lock-sgo-source.cjs');
const now=Date.parse('2026-12-20T18:00:00Z'),stamp='2026-12-20T17:55:00Z',start='2026-12-20T20:00:00Z';
const usage={success:true,data:{tier:'amateur',isActive:true,rateLimits:{'per-month':{'max-entities':2500,'current-entities':10},'per-minute':{'max-requests':10,'current-requests':1}}}};
function fixture(sport='NBA',stat='points'){
 const pid='TEST_PLAYER_1_'+sport,odd=side=>({statID:stat,statEntityID:pid,periodID:'game',betTypeID:'ou',sideID:side,byBookmaker:{draftkings:{available:true,overUnder:'25.5',lastUpdatedAt:stamp}}});
 return {success:true,data:[{leagueID:sport,eventID:'TEST_EVENT',status:{startsAt:start,started:false},teams:{home:{teamID:'TEST_HOME',names:{long:'Test Home'}},away:{teamID:'TEST_AWAY',names:{long:'Test Away'}}},players:{[pid]:{playerID:pid,name:'Test Player',teamID:'TEST_HOME'}},odds:{over:odd('over'),under:odd('under')}}],nextCursor:'not followed'};
}
test('documented stat mappings and paired market identity across six leagues',()=>{
 for(const [sport,stat,expected,role] of [['NFL','passing_yards','Passing Yards',null],['NCAAF','rushing_yards','Rushing Yards',null],['NBA','points','Points',null],['NCAAB','assists','Assists',null],['MLB','pitching_strikeouts','strikeouts','PITCHER'],['NHL','shots_onGoal','shots','SKATER']]){
  const r=extract(fixture(sport,stat),sport,now,'draftkings');assert.equal(r.status,'PROVIDER_SNAPSHOT_UNVERIFIED');assert.equal(r.markets.length,1);assert.equal(r.markets[0].stat,expected);assert.equal(r.markets[0].role,role);assert.equal(r.markets[0].providerOpponentId,'TEST_AWAY');assert.equal(r.markets[0].marketLineVerified,false);assert.equal(r.diagnostics.paginationFollowed,false);
 }
});
test('withhold unmatched lines, old quotes, unknown players and started events',()=>{
 const a=fixture();a.data[0].odds.under.byBookmaker.draftkings.overUnder='26.5';assert.equal(extract(a,'NBA',now).markets.length,0);
 const b=fixture();b.data[0].odds.under.byBookmaker.draftkings.lastUpdatedAt='2026-12-20T17:00:00Z';assert.equal(extract(b,'NBA',now).markets.length,0);
 const c=fixture();c.data[0].players={};assert.equal(extract(c,'NBA',now).markets.length,0);
 const d=fixture();d.data[0].status.started=true;assert.equal(extract(d,'NBA',now).reason,'INVALID_PREGAME_EVENT');
});
test('disabled or insufficient free quota cannot request event data; no retry',async()=>{
 let count=0;const disabled=createMarketSource({env:{},fetcher:async()=>{count++;throw Error();}});assert.equal((await disabled.snapshot({sport:'NBA',bookmaker:'draftkings'})).reason,'PROVIDER_NOT_CONFIGURED');assert.equal(count,0);
 const near=structuredClone(usage);near.data.rateLimits['per-month']['current-entities']=2497;
 const env={PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY'};
 const source=createMarketSource({env,clock:()=>now,fetcher:async()=>{count++;return Response.json(near);}});
 assert.equal((await source.snapshot({sport:'NBA',bookmaker:'draftkings'})).reason,'QUOTA_RESERVE_REQUIRED');assert.equal(count,1);
 assert.equal((await source.snapshot({sport:'NBA',bookmaker:'draftkings'})).reason,'LOCAL_REQUEST_COOLDOWN');assert.equal(count,1);
 assert.equal(usageGate({success:true,data:{...usage.data,tier:'rookie'}}),'FREE_TIER_NOT_CONFIRMED');
 assert.equal(usageGate({success:true,data:{...usage.data,rateLimits:{}}}),'QUOTA_NOT_CONFIRMED');
});
test('exactly one usage request and one event request, no cursor or credentials in result',async()=>{
 const calls=[];const source=createMarketSource({env:{PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY'},clock:()=>now,fetcher:async(u,o)=>{calls.push(u);assert.equal(o.headers['X-Api-Key'],'TEST_KEY');assert.equal(o.redirect,'error');return Response.json(calls.length===1?usage:fixture());}});
 const r=await source.snapshot({sport:'NBA',bookmaker:'draftkings'});
 assert.equal(r.requests,2);assert.equal(r.markets.length,1);assert.equal(calls.length,2);assert.match(calls[0],/account\/usage$/);assert.match(calls[1],/limit=1/);assert.doesNotMatch(calls[1],/cursor|TEST_KEY/);assert.doesNotMatch(JSON.stringify(r),/TEST_KEY/);
 const rateLimited=createMarketSource({env:{PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY'},clock:()=>now,fetcher:async()=>new Response('',{status:429})});assert.equal((await rateLimited.snapshot({sport:'NBA',bookmaker:'draftkings'})).reason,'PROVIDER_RATE_LIMITED');
});
test('one bounded event fetch serves both books; cache expires and rechecks quote freshness',async()=>{
 const env={PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY'};
 let t=now;const calls=[],data=fixture();
 for(const o of Object.values(data.data[0].odds))o.byBookmaker.fanduel={...o.byBookmaker.draftkings,overUnder:'26.5'};
 const source=createMarketSource({env,clock:()=>t,fetcher:async u=>{calls.push(u);return Response.json(u.endsWith('account/usage')?usage:data);}});
 const first=await source.snapshot({sport:'NBA',bookmaker:'draftkings'});
 assert.equal(first.requests,2);assert.equal(first.cacheHit,false);assert.equal(first.markets[0].line,25.5);
 assert.equal(new URL(calls[1]).searchParams.get('bookmakerID'),'draftkings,fanduel');
 assert.equal(first.quotaAtFetch.monthlyRemainingAtCheck,2490);assert.equal(first.quotaAtFetch.monthlyReserve,250);
 t+=300000;
 const cached=await source.snapshot({sport:'NBA',bookmaker:'fanduel'});
 assert.equal(cached.requests,0);assert.equal(cached.cacheHit,true);assert.equal(cached.markets[0].line,26.5);assert.equal(cached.markets[0].bookmaker,'fanduel');assert.equal(cached.capturedAt,first.capturedAt);
 cached.markets[0].line=99;
 assert.equal((await source.snapshot({sport:'NBA',bookmaker:'fanduel'})).markets[0].line,26.5);
 assert.equal(calls.length,2);
 t=now+600000;const expired=await source.snapshot({sport:'NBA',bookmaker:'draftkings'});assert.equal(expired.requests,2);assert.equal(expired.cacheHit,false);assert.equal(calls.length,4);
 // Past the freshness limit, even a cached response must withhold stale quotes.
 t+=1000;assert.equal((await source.snapshot({sport:'NBA',bookmaker:'fanduel'})).markets.length,0);
});
test('the 10% monthly reserve blocks new requests at 2250 objects',()=>{
 const near=structuredClone(usage);near.data.rateLimits['per-month']['current-entities']=2250;
 assert.equal(usageGate(near),'QUOTA_RESERVE_REQUIRED');
 near.data.rateLimits['per-month']['current-entities']=2249;assert.equal(usageGate(near),null);
});

test('shared event probe uses one event retrieval, zero second-book requests and aggregate-only logs',async()=>{
 const {probeBothBooks}=require('../scripts/prop-lock-sgo-probe.cjs');
 const env={PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY'};
 const data=fixture(),calls=[];
 for(const o of Object.values(data.data[0].odds))o.byBookmaker.fanduel={...o.byBookmaker.draftkings,overUnder:'26.5'};
 const source=createMarketSource({env,clock:()=>now,fetcher:async u=>{calls.push(u);return Response.json(u.endsWith('account/usage')?usage:data);}});
 assert.equal(source.cachedSnapshot({sport:'NBA',bookmaker:'fanduel'}).reason,'NO_FRESH_CACHED_SNAPSHOT');assert.equal(calls.length,0);
 const r=await probeBothBooks(source);assert.equal(r.status,'SHARED_EVENT_TWO_BOOKS_RECEIVED_UNVERIFIED');assert.equal(r.totalRequests,2);assert.equal(r.eventsReturned,1);assert.equal(r.books[1].requests,0);assert.equal(r.books[1].cacheHit,true);
 assert.deepEqual(r.displayedSample,{matchedPlayerStatGroups:1,groupsWithSharedLine:0,groupsWithoutSharedLine:1});
 assert.equal(r.marketLineVerified,false);assert.equal(calls.length,2);assert.doesNotMatch(JSON.stringify(r),/TEST_KEY|TEST_PLAYER|TEST_EVENT|Test Player|25\.5|26\.5/);
});
test('probe never retries for absent second book or expired cache',async()=>{
 const {probeBothBooks}=require('../scripts/prop-lock-sgo-probe.cjs');
 const env={PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY'};
 let count=0,t=now;
 const source=createMarketSource({env,clock:()=>t,fetcher:async u=>{count++;return Response.json(u.endsWith('account/usage')?usage:fixture());}});
 const r=await probeBothBooks(source);assert.equal(r.reason,'TWO_BOOK_DATA_NOT_AVAILABLE');assert.equal(r.totalRequests,2);assert.equal(count,2);
 t+=600001;assert.equal(source.cachedSnapshot({sport:'NBA',bookmaker:'fanduel'}).reason,'NO_FRESH_CACHED_SNAPSHOT');assert.equal(count,2);
 const disabled=await probeBothBooks(createMarketSource({env:{},fetcher:async()=>{throw Error('MUST_NOT_FETCH');}}));assert.equal(disabled.reason,'PROVIDER_NOT_CONFIGURED');assert.equal(disabled.totalRequests,0);
});

test('independent NBA schedule check is exact, bounded, cached and separate from player validation',async()=>{
 const {compareSchedule,createScheduleSource,attachScheduleReview}=require('../scripts/prop-lock-market-schedule.cjs');
 let time=now;
 const m={sport:'NBA',eventId:'PROVIDER_EVENT',providerHomeId:'HOME',providerAwayId:'AWAY',providerHomeName:'Atlanta Hawks',providerAwayName:'Boston Celtics',providerTeamId:'HOME',providerOpponentId:'AWAY',startsAt:start};
 const game={id:'40112345',date:'2026-12-20T20:00Z',competitions:[{competitors:[{homeAway:'home',team:{displayName:'Atlanta Hawks',abbreviation:'ATL'}},{homeAway:'away',team:{displayName:'Boston Celtics',abbreviation:'BOS'}}]}],status:{type:{state:'pre',completed:false,name:'STATUS_SCHEDULED'}}};
 const data={events:[game]};
 const r=compareSchedule(data,m,now);assert.equal(r.status,'INDEPENDENT_SCHEDULE_MATCH');assert.equal(r.espnAwayCode,'BOS');assert.equal(r.upcomingMatchupVerified,false);
 assert.equal(compareSchedule(data,{...m,providerHomeName:m.providerAwayName,providerAwayName:m.providerHomeName},now).reason,'EXACT_SCHEDULE_MATCH_NOT_FOUND');
 assert.equal(compareSchedule(data,{...m,startsAt:'2026-12-20T20:01:00Z'},now).reason,'EXACT_SCHEDULE_MATCH_NOT_FOUND');
 assert.equal(compareSchedule({events:[{...game,status:{type:{state:'pre',completed:false,name:'STATUS_POSTPONED'}}}]},m,now).reason,'INDEPENDENT_GAME_NOT_UPCOMING');
 assert.equal(compareSchedule({events:[game,{...game,id:'40112346'}]},m,now).reason,'AMBIGUOUS_SCHEDULE_MATCH');
 assert.equal(compareSchedule(data,m,Date.parse(start)).reason,'INVALID_UPCOMING_PROVIDER_EVENT');
 let calls=0;const disabled=createScheduleSource({env:{},fetcher:async()=>{calls++;throw Error();}});assert.equal((await disabled.match(m)).reason,'SCHEDULE_NOT_CONFIGURED');assert.equal(calls,0);
 const source=createScheduleSource({env:{PROP_LOCK_SCHEDULE_ENABLED:'true'},clock:()=>time,fetcher:async(u,o)=>{calls++;assert.equal(new URL(u).hostname,'site.api.espn.com');assert.equal(new URL(u).searchParams.get('dates'),'20261220');assert.equal(o.redirect,'error');assert.equal(o.headers['X-Api-Key'],undefined);return Response.json(data);}});
 const snapshot={status:'PROVIDER_SNAPSHOT_UNVERIFIED',markets:[m,{...m,providerTeamId:'AWAY',providerOpponentId:'HOME'}]};
 const attached=await attachScheduleReview(snapshot,source);assert.equal(attached.scheduleReview.status,'INDEPENDENT_SCHEDULE_MATCH');assert.equal(attached.scheduleReview.requests,1);assert.equal(attached.upcomingMatchupVerified,false);assert.equal(calls,1);
 time+=1000;assert.equal((await attachScheduleReview(snapshot,source)).scheduleReview.requests,0);assert.equal(calls,1);
 assert.equal((await attachScheduleReview({...snapshot,markets:[m,{...m,eventId:'OTHER'}]},source)).scheduleReview.reason,'PROVIDER_EVENT_CONFLICT');assert.equal(calls,1);
 time=Date.parse(start);assert.equal((await source.match(m)).reason,'INVALID_UPCOMING_PROVIDER_EVENT');assert.equal(calls,1);
});

test('schedule routes are scoped to six leagues and never reuse another league cache',async()=>{
 const {createScheduleSource}=require('../scripts/prop-lock-market-schedule.cjs');
 const m={eventId:'P',providerHomeId:'H',providerAwayId:'A',providerHomeName:'Test Home',providerAwayName:'Test Away',startsAt:start};
 const g={id:'40123456',date:start,competitions:[{competitors:[{homeAway:'home',team:{id:'1',displayName:'Test Home',abbreviation:'TH'}},{homeAway:'away',team:{id:'2',displayName:'Test Away',abbreviation:'TA'}}]}],status:{type:{state:'pre',completed:false,name:'STATUS_SCHEDULED'}}};
 let t=now;const paths=[];const source=createScheduleSource({env:{PROP_LOCK_SCHEDULE_ENABLED:'true'},clock:()=>t,fetcher:async u=>{paths.push(new URL(u).pathname);return Response.json({events:[g]});}});
 for(const [sport,route] of [['NBA','basketball/nba'],['NFL','football/nfl'],['MLB','baseball/mlb'],['NHL','hockey/nhl'],['NCAAB','basketball/mens-college-basketball'],['NCAAF','football/college-football']]){
  const r=await source.match({...m,sport});assert.equal(r.status,'INDEPENDENT_SCHEDULE_MATCH');assert.equal(r.espnHomeId,'1');assert.equal(r.sport,sport);assert.equal(r.requests,1);assert.match(paths.at(-1),new RegExp(route+'/scoreboard$'));assert.equal((await source.match({...m,sport})).requests,0);t+=60001;
 }
 assert.equal(paths.length,6);
});
test('NBA roster review uses both ESPN athlete ID rosters, with no inferred availability',async()=>{
 const {createRosterSource,parseRoster}=require('../scripts/prop-lock-market-roster.cjs');
 const home={team:{id:'1',displayName:'Test Home'},athletes:[{id:'123',fullName:'Test Player'}]},away={team:{id:'2',displayName:'Test Away'},athletes:[{id:'456',fullName:'Other Player'}]};
 const m={sport:'NBA',providerHomeId:'H',providerAwayId:'A',providerHomeName:'Test Home',providerAwayName:'Test Away',providerTeamId:'H',providerOpponentId:'A',playerName:'Test Player',startsAt:start,historicalIdentity:{status:'HISTORICAL_CANDIDATE_ONLY',playerKey:'nba:123'}};
 const s={status:'PROVIDER_SNAPSHOT_UNVERIFIED',scheduleReview:{status:'INDEPENDENT_SCHEDULE_MATCH',source:'ESPN',sport:'NBA',espnHomeId:'1',espnAwayId:'2',startsAt:start,fetchedAt:new Date(now).toISOString()},markets:[m,{...m,providerTeamId:'A',providerOpponentId:'H'},{...m,playerName:'Wrong Name'},{...m,historicalIdentity:{status:'WITHHELD'}}]};
 let calls=0;const source=createRosterSource({env:{PROP_LOCK_ROSTER_ENABLED:'true'},clock:()=>now,fetcher:async(u,o)=>{calls++;assert.equal(new URL(u).hostname,'site.api.espn.com');assert.equal(o.headers['X-Api-Key'],undefined);return Response.json(u.includes('/1/roster')?home:away);}});
 const result=await source.check(s);assert.equal(result.rosterRequests,2);assert.equal(result.rosterReview.corroborated,1);assert.equal(result.markets[0].rosterEvidence.status,'ROSTER_ID_AND_NAME_CORROBORATED');assert.equal(result.markets[0].rosterEvidence.upcomingAvailabilityVerified,false);assert.equal(result.markets[1].rosterEvidence.reason,'PLAYER_ON_OPPOSITE_ROSTER');assert.equal(result.markets[2].rosterEvidence.reason,'ROSTER_NAME_CONFLICT_OR_AMBIGUOUS');assert.equal(result.markets[3].rosterEvidence.reason,'HISTORICAL_IDENTITY_REQUIRED');
 assert.equal((await source.check(s)).rosterRequests,0);assert.equal(calls,2);
 assert.equal((await source.check({...s,scheduleReview:null})).rosterReview.reason,'FRESH_MATCHED_SCHEDULE_REQUIRED');assert.equal(calls,2);
 assert.equal(parseRoster({...home,athletes:[home.athletes[0],home.athletes[0]]},'1','Test Home').reason,'INVALID_ROSTER_ATHLETE');
 assert.equal(parseRoster(home,'2','Test Away').reason,'ROSTER_TEAM_OR_SCHEMA_CONFLICT');
});

test('integrated live context probe gates historical source before odds and reuses one event for both books',async()=>{
 const {integratedProbe}=require('../scripts/prop-lock-integrated-market-probe.cjs');
 const {createScheduleSource}=require('../scripts/prop-lock-market-schedule.cjs'),{createRosterSource}=require('../scripts/prop-lock-market-roster.cjs');
 const env={PROP_LOCK_MARKET_ENABLED:'true',SPORTSGAMEODDS_API_KEY:'TEST_KEY',PROP_LOCK_SCHEDULE_ENABLED:'true',PROP_LOCK_ROSTER_ENABLED:'true'};
 let marketCalls=0,espnCalls=0;const data=fixture();
 for(const o of Object.values(data.data[0].odds))o.byBookmaker.fanduel={...o.byBookmaker.draftkings};
 const source=createMarketSource({env,clock:()=>now,fetcher:async u=>{marketCalls++;return Response.json(u.endsWith('account/usage')?usage:data);}});
 const missing=await integratedProbe({session:null,marketSource:source});assert.equal(missing.reason,'NBA_HISTORY_UNAVAILABLE_BEFORE_PROVIDER_FETCH');assert.equal(marketCalls,0);
 const session={status:'HISTORICAL_SESSION_OPEN',coverage:[{sport:'NBA',status:'ARCHIVE_LOADED_UNVERIFIED'}],search:()=>({status:'HISTORICAL_PLAYER_SEARCH',totalMatches:1,players:[{sport:'NBA',name:'Test Player',playerKey:'nba:123',latestObservedTeam:'ATL',statOptions:[{stat:'Points',role:null}]}]})};
 const g={id:'4012345',date:start,competitions:[{competitors:[{homeAway:'home',team:{id:'1',displayName:'Test Home',abbreviation:'ATL'}},{homeAway:'away',team:{id:'2',displayName:'Test Away',abbreviation:'BOS'}}]}],status:{type:{state:'pre',completed:false,name:'STATUS_SCHEDULED'}}};
 const scheduleSource=createScheduleSource({env,clock:()=>now,fetcher:async()=>{espnCalls++;return Response.json({events:[g]});}});
 const rosterSource=createRosterSource({env,clock:()=>now,fetcher:async u=>{espnCalls++;const home=u.includes('/1/roster');return Response.json({team:{id:home?'1':'2',displayName:home?'Test Home':'Test Away'},athletes:[{id:home?'123':'456',displayName:home?'Test Player':'Other Player'}]});}});
 const result=await integratedProbe({session,marketSource:source,scheduleSource,rosterSource});
 assert.equal(result.status,'SHARED_EVENT_TWO_BOOKS_RECEIVED_UNVERIFIED');assert.equal(result.context.status,'PARTIAL_LIVE_CONTEXT_CORROBORATED');assert.equal(result.context.rosterCorroborated,2);assert.equal(result.totalRequests,2);assert.equal(result.context.independentRequests,3);assert.equal(marketCalls,2);assert.equal(espnCalls,3);
 assert.equal(result.context.marketLineVerified,false);assert.equal(result.context.upcomingAvailabilityVerified,false);assert.doesNotMatch(JSON.stringify(result),/TEST_KEY|TEST_PLAYER|Test Player|TEST_EVENT/);
});

test('NBA league injury evidence requires exact ID, team, name and a recent source date; absence is not clearance',async()=>{
 const {createAvailabilitySource,parseInjuries,reviewAvailability}=require('../scripts/prop-lock-market-availability.cjs');
 const recent=new Date(now-3600000).toISOString(),old=new Date(now-2*86400000).toISOString();
 const row=(id,n,status,date)=>({athlete:{id,displayName:n},status,date});
 const raw={injuries:[{team:{id:'1'},injuries:[row('123','Player A','Out',recent),row('124','Player B','Questionable',old),row('126','Player D','Active',recent),row('127','Player E','Out',null)]},{team:{id:'2'},injuries:[row('128','Player F','Out',recent)]}]};
 const m=(id,n)=>({sport:'NBA',providerHomeId:'H',providerAwayId:'A',providerTeamId:'H',playerName:n,historicalIdentity:{playerKey:'nba:'+id},rosterEvidence:{status:'ROSTER_ID_AND_NAME_CORROBORATED'}});
 const snapshot={markets:[m('123','Player A'),m('124','Player B'),m('125','Player C'),m('126','Player D'),m('127','Player E'),m('128','Player F'),{...m('123','Player A'),rosterEvidence:null}],scheduleReview:{status:'INDEPENDENT_SCHEDULE_MATCH',source:'ESPN',sport:'NBA',espnHomeId:'1',espnAwayId:'2',startsAt:start,fetchedAt:new Date(now).toISOString()},rosterReview:{status:'ROSTER_COMPARISON_COMPLETE',corroborated:6}};
 const report=parseInjuries(raw);assert.equal(report.status,'INJURY_SCHEMA_OBSERVED');
 const result=reviewAvailability(snapshot,report,now);assert.equal(result.markets[0].availabilityEvidence.status,'REPORTED_CONCERN_REVIEW_ONLY');assert.equal(result.markets[0].availabilityEvidence.designation,'OUT');assert.equal(result.markets[0].availabilityEvidence.upcomingAvailabilityVerified,false);assert.equal(result.markets[1].availabilityEvidence.status,'STALE_REPORT_REVIEW');assert.equal(result.markets[2].availabilityEvidence.reason,'NO_MATCHED_INJURY_ENTRY_NOT_CLEARANCE');assert.equal(result.markets[3].availabilityEvidence.status,'REPORTED_STATUS_NOT_CLEARANCE');assert.equal(result.markets[4].availabilityEvidence.reason,'INJURY_DATE_UNVERIFIED');assert.equal(result.markets[5].availabilityEvidence.reason,'INJURY_ID_TEAM_OR_NAME_CONFLICT');assert.equal(result.markets[6].availabilityEvidence.reason,'ROSTER_IDENTITY_REQUIRED');
 assert.equal(result.availabilityReview.reportedConcerns,1);assert.equal(result.availabilityReview.unknown,2);assert.equal(result.availabilityReview.automaticAdjustment,null);
 let calls=0;const source=createAvailabilitySource({env:{PROP_LOCK_AVAILABILITY_ENABLED:'true'},clock:()=>now,fetcher:async(u,o)=>{calls++;assert.equal(new URL(u).pathname,'/apis/site/v2/sports/basketball/nba/injuries');assert.equal(o.headers['X-Api-Key'],undefined);return Response.json(raw);}});
 assert.equal((await source.check({...snapshot,rosterReview:null})).availabilityReview.reason,'FRESH_SCHEDULE_AND_CORROBORATED_ROSTER_REQUIRED');assert.equal(calls,0);
 assert.equal((await source.check(snapshot)).availabilityRequests,1);assert.equal((await source.check(snapshot)).availabilityRequests,0);assert.equal(calls,1);
});

test('injury group direct IDs and exact ESPN player links resolve without using injury-event IDs',()=>{
 const {parseInjuries}=require('../scripts/prop-lock-market-availability.cjs');
 const link=id=>({href:'https://www.espn.com/nba/player/_/id/'+id+'/test-player'});
 const data={injuries:[{id:'1',displayName:'Test Team',injuries:[
  {id:'99999999',athlete:{displayName:'Player A',links:[link('123')],team:{id:'1'}},status:'Out',date:stamp},
  {athlete:{id:'124',displayName:'Player B',links:[link('999')]},status:'Out',date:stamp},
  {athlete:{displayName:'Player C',links:[{href:'https://example.com/nba/player/_/id/125/test-player'}]},status:'Out',date:stamp}
 ]}]};
 const r=parseInjuries(data);assert.equal(r.status,'INJURY_SCHEMA_OBSERVED');assert.equal(r.byId.has('123'),true);assert.equal(r.byId.has('99999999'),false);assert.equal(r.byId.has('124'),false);assert.equal(r.missingIdentity,2);assert.equal(r.unresolvedNames.get('1').has('player b'),true);assert.equal(r.unresolvedNames.get('1').has('player c'),true);
 assert.equal(parseInjuries({injuries:[{...data.injuries[0],team:{id:'2'}}]}).reason,'INJURY_TEAM_SCHEMA_CONFLICT');
});
