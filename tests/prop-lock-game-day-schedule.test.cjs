'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createGameDaySource,normalize,dayET,ROUTES}=require('../scripts/prop-lock-game-day-schedule.cjs');
const now=Date.parse('2026-12-29T17:00:00Z'),start='2026-12-29T18:00Z';
function fixture(sport='NBA',time=start){
 const status={type:{state:'pre',completed:false,name:'STATUS_SCHEDULED'}};
 const event={id:'1234',date:time,status,competitions:[{id:'1234',date:time,status,neutralSite:false,venue:{id:'8',fullName:'Arena',address:{city:'Atlanta'},indoor:true},competitors:[{homeAway:'home',team:{id:'1',abbreviation:'ATL',displayName:'Atlanta'}},{homeAway:'away',team:{id:'2',abbreviation:'BOS',displayName:'Boston'}}]}]};
 return {leagues:[{slug:ROUTES[sport].split('/')[1]}],events:[event]};
}
test('all six league scopes; exact team IDs and Eastern date; no coverage or roster claim',()=>{
 for(const sport of Object.keys(ROUTES)){const r=normalize(fixture(sport),sport,'2026-12-29');assert.equal(r.status,'SCOREBOARD_OBSERVED');assert.equal(r.events[0].home.espnTeamId,'1');assert.equal(r.coverageComplete,false);assert.equal(r.contextVerified,false);assert.equal(r.paidRequests,0);}
 assert.equal(dayET(Date.parse('2026-12-30T03:00Z')),'2026-12-29');
});
test('duplicate IDs, wrong league, identity conflict, out-of-date and empty results fail safely',()=>{
 const p=fixture();p.events.push(p.events[0]);assert.equal(normalize(p,'NBA','2026-12-29').status,'UNAVAILABLE');
 assert.equal(normalize(fixture(),'NHL','2026-12-29').status,'UNAVAILABLE');
 const q=fixture();q.events[0].competitions[0].competitors[1].team.id='1';assert.equal(normalize(q,'NBA','2026-12-29').status,'NO_VALID_EVENTS');
 assert.equal(normalize(fixture('NBA','2026-12-30T07:00Z'),'NBA','2026-12-29').withheld,1);
 const e=fixture();e.events=[];assert.equal(normalize(e,'NBA','2026-12-29').status,'NO_EVENTS_REPORTED');
});
test('selection and public requests bounded, cache reuse, past start cannot remain pregame',async()=>{
 let t=now,calls=0;const p=fixture('NBA','2026-12-29T17:02Z');const s=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'},clock:()=>t,fetcher:async(url,opts)=>{calls++;assert.match(url,/basketball\/nba\/scoreboard\?dates=20261229&limit=200$/);assert.equal(opts.credentials,'omit');return new Response(JSON.stringify(p));}});
 assert.equal((await s.snapshot({sport:'NBA',date:'x'})).requests,0);
 const a=await s.snapshot({sport:'NBA'});assert.ok(a.events[0].pregameScheduleObserved);assert.equal(a.requests,1);
 t+=180000;const b=await s.snapshot({sport:'NBA'});assert.equal(b.events[0].state,'START_PASSED_UNCONFIRMED');assert.equal(b.requests,0);assert.equal(calls,1);
});
test('rate limit stops all leagues, no paid calls, explicit enablement',async()=>{
 let calls=0;const f=async()=>{calls++;return new Response('',{status:429});};
 const off=createGameDaySource({env:{},fetcher:f,clock:()=>now});assert.equal((await off.snapshot({sport:'NFL'})).requests,0);
 const s=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'},fetcher:f,clock:()=>now});assert.equal((await s.snapshot({sport:'NFL'})).reason,'SCOREBOARD_RATE_LIMIT_OR_ACCESS');assert.equal((await s.snapshot({sport:'NBA'})).requests,0);assert.equal(calls,1);
});
test('six request rolling ceiling including empty and failed responses',async()=>{
 let t=now,calls=0;const s=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'},clock:()=>t,fetcher:async()=>{calls++;return new Response('',{status:500});}});
 for(const sport of Object.keys(ROUTES))assert.equal((await s.snapshot({sport})).requests,1);t+=60001;assert.equal((await s.snapshot({sport:'NBA'})).requests,0);assert.equal(calls,6);
});

test('private server returns game-day evidence without calling market source',async()=>{
 const {createResearchServer}=require('../scripts/prop-lock-research-server.cjs');
 let requests=0,marketCalls=0;
 const gameDaySource=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'},clock:()=>now,fetcher:async()=>{requests++;return new Response(JSON.stringify(fixture()));}});
 const server=createResearchServer({status:'HISTORICAL_SESSION_OPEN',coverage:[]},{gameDaySource,marketSource:{enabled:()=>false,snapshot:async()=>{marketCalls++;throw Error('not allowed');}}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 try{
  const info=await (await fetch(url+'/api/session')).json();assert.equal(info.gameDayConfigured,true);
  const get=()=>fetch(url+'/api/game-day-schedule',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sport:'NBA'})}).then(r=>r.json());
  assert.equal((await get()).events.length,1);assert.equal((await get()).cacheHit,true);assert.equal(requests,1);assert.equal(marketCalls,0);
 }finally{await new Promise(r=>server.close(r));}
});

test('source team code is optional metadata; IDs, names and competitor agreement stay mandatory',()=>{
 const p=fixture('NCAAB'),c=p.events[0].competitions[0].competitors;
 c[0].team.abbreviation='St. X';delete c[1].team.abbreviation;
 let r=normalize(p,'NCAAB','2026-12-29');assert.equal(r.events.length,1);assert.equal(r.events[0].home.code,'St. X');assert.equal(r.events[0].away.code,null);
 c[0].id='99';r=normalize(p,'NCAAB','2026-12-29');assert.equal(r.withheldReasons.COMPETITOR_TEAM_ID_CONFLICT,1);
 delete c[0].id;delete c[0].team.id;r=normalize(p,'NCAAB','2026-12-29');assert.equal(r.withheldReasons.MISSING_OR_INVALID_TEAM_ID,1);
});
