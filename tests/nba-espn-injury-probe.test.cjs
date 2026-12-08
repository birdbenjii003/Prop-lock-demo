'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {audit,fetchInjuries}=require('../scripts/nba-espn-injury-probe.cjs');
const now=Date.parse('2026-12-08T12:00:00Z');
const roster={players:[{id:'123',name:'Fixture Player',team:'BOS'}]};
const row={athlete:{id:'123',displayName:'Fixture Player'},status:'Out',date:'2026-12-08T11:30:00Z'};
test('observed schema is diagnostic only, not game-specific availability',()=>{const x=audit({injuries:[{injuries:[row]}]},roster,{now});assert.equal(x.status,'DIAGNOSTIC_RESPONSE_OBSERVED');assert.equal(x.matchedRoster,1);assert.equal(x.publicationEnabled,false);assert.equal(x.gameSpecificAvailabilityVerified,false);});
test('stale, future, duplicate and missing evidence explicitly counted',()=>{const x=audit({injuries:[{injuries:[row,{...row,date:'2026-12-07T12:00:00Z',athlete:{...row.athlete,displayName:'Wrong Name'}},{...row,date:'2026-12-09T12:00:00Z'},{athlete:{},date:'unknown'}]}]},roster,{now});assert.equal(x.staleDates,1);assert.equal(x.futureDates,1);assert.equal(x.duplicateIds,2);assert.equal(x.nameConflicts,1);assert.equal(x.missingDates,1);assert.equal(x.invalidIds,1);assert.equal(x.missingStatuses,1);});
test('invalid group or HTTP response remains unavailable',async()=>{assert.equal(audit({injuries:[{}]},roster,{now}).status,'UNRECOGNIZED_SCHEMA');await assert.rejects(fetchInjuries({fetcher:async()=>new Response('',{status:403})}),/INJURY_HTTP_403/);});

test('exact ESPN athlete links recover IDs without trusting injury event IDs',()=>{
 const {athleteIdentity}=require('../scripts/nba-espn-injury-probe.cjs');
 const link={href:'https://www.espn.com/nba/player/_/id/123/fixture-player'};
 assert.equal(athleteIdentity({links:[link]}).id,'123');
 assert.equal(athleteIdentity({id:'456',links:[link]}).reason,'CONFLICTING_IDS');
 assert.equal(athleteIdentity({links:[link,{href:'https://www.espn.com/nba/player/_/id/456/other'}]}).id,null);
 assert.equal(athleteIdentity({links:[{href:'https://evil.example/nba/player/_/id/123/fixture-player'}]}).id,null);
 assert.equal(athleteIdentity({links:[{href:'https://www.espn.com/nfl/player/_/id/123/fixture-player'}]}).id,null);
});
test('recovered IDs require exact names for roster match; feed timestamp is separate from row date',()=>{
 const linked={...row,id:'999',athlete:{displayName:'Fixture Player',links:[{href:'https://www.espn.com/nba/player/_/id/123/fixture-player'}]},date:'2026-12-01T00:00:00Z'};
 const x=audit({timestamp:'2026-12-08T11:59:00Z',injuries:[{injuries:[linked]}]},roster,{now});
 assert.equal(x.recoveredIds,1);assert.equal(x.matchedRoster,1);assert.equal(x.invalidIds,0);assert.equal(x.staleDates,1);assert.equal(x.feedTimestampStatus,'WITHIN_HOUR');assert.equal(x.entryDateSemantics,'UNVERIFIED');assert.equal(x.gameSpecificAvailabilityVerified,false);
 const y=audit({timestamp:'2026-12-09T00:00:00Z',injuries:[{injuries:[{...linked,athlete:{...linked.athlete,displayName:'Wrong Name'}}]}]},roster,{now});
 assert.equal(y.nameConflicts,1);assert.equal(y.matchedRoster,0);assert.equal(y.feedTimestampStatus,'FUTURE');
});

test('feed timestamps with explicit UTC offsets are parsed without conflating row dates',()=>{const x=audit({timestamp:'2026-12-08T06:59:00-05:00',injuries:[{injuries:[row]}]},roster,{now});assert.equal(x.feedTimestampStatus,'WITHIN_HOUR');assert.equal(x.feedTimestamp,'2026-12-08T11:59:00.000Z');});

test('team roster comparison validates exact identity and rejects conflicting team or duplicate evidence',async()=>{
 const {matchTeams}=require('../scripts/nba-espn-injury-probe.cjs');
 const entry=(id,name,teamId)=>({athlete:{id,displayName:name,team:{id:teamId}},status:'Out'});
 const raw={injuries:[{id:'2',injuries:[entry('123','Fixture Player','2'),entry('124','Wrong Name','2'),entry('125','Other Player','1'),entry('126','Duplicate','2'),entry('127','Missing','2')]},{id:'1',injuries:[entry('126','Duplicate','1')]},{id:'999',injuries:[entry('999','Unknown Team Player','999')]}]};
 const requests=[];
 const x=await matchTeams(raw,{clock:()=>now,fetchRoster:async team=>{requests.push(team);return {provider:'ESPN',fetchedAt:new Date(now).toISOString(),players:[{id:'123',name:'Fixture Player',team},{id:'124',name:'Correct Name',team},{id:'125',name:'Other Player',team}]};}});
 assert.deepEqual(requests,['BOS','ATL']);assert.equal(x.matched,1);assert.equal(x.results[0].nameConflict,1);assert.equal(x.results[0].teamConflict,1);assert.equal(x.results[0].ambiguousId,1);assert.equal(x.results[0].missingRosterId,1);assert.equal(x.unrecognizedOrDuplicateGroups,1);assert.equal(x.gameSpecificAvailabilityVerified,false);
});
test('roster request cap and stale roster rejection',async()=>{
 const {matchTeams}=require('../scripts/nba-espn-injury-probe.cjs');
 let calls=0;const raw={injuries:['1','2','3','4','5'].map(id=>({id,injuries:[row]}))};
 const x=await matchTeams(raw,{clock:()=>now,fetchRoster:async team=>{calls++;return {provider:'ESPN',fetchedAt:new Date(now-7200000).toISOString(),players:[{id:'123',name:'Fixture Player',team}]};}});
 assert.equal(calls,4);assert.equal(x.matched,0);assert.ok(x.results.every(r=>r.status==='ROSTER_UNAVAILABLE'));await assert.rejects(matchTeams(raw,{limit:5}));
});

test('duplicate identity in unrecognized team group still quarantines valid-group row',async()=>{const {matchTeams}=require('../scripts/nba-espn-injury-probe.cjs');const raw={injuries:[{id:'2',injuries:[row]},{id:'999',injuries:[row]}]};const x=await matchTeams(raw,{clock:()=>now,fetchRoster:async()=>({provider:'ESPN',fetchedAt:new Date(now).toISOString(),players:roster.players})});assert.equal(x.matched,0);assert.equal(x.results[0].ambiguousId,1);assert.equal(x.unrecognizedOrDuplicateGroups,1);});

test('browser general listing preserves identity, freshness and non-game-specific semantics',()=>{
 const {listing}=require('../scripts/nba-espn-injury-browser');
 const freshRoster={...roster,provider:'ESPN',fetchedAt:new Date(now).toISOString()};
 const raw={timestamp:'2026-12-08T11:59:00Z',injuries:[{id:'2',injuries:[{...row,date:'2026-12-01T00:00:00Z'}]}]};
 const opts={now,fetchedAt:new Date(now).toISOString()};
 const x=listing(raw,freshRoster,'BOS',opts);assert.equal(x.status,'GENERAL_LISTING_ONLY');assert.equal(x.players.length,1);assert.equal(x.players[0].status,'Out');assert.equal(x.gameSpecificAvailabilityVerified,false);assert.equal(x.entryDateSemantics,'UNVERIFIED');
 assert.equal(listing(raw,freshRoster,'ATL',opts).status,'UNAVAILABLE');
 assert.equal(listing(raw,freshRoster,'BOS',{...opts,now:now+3600000}).status,'UNAVAILABLE');
 const duplicate={...raw,injuries:[...raw.injuries,{id:'999',injuries:[row]}]};
 assert.equal(listing(duplicate,freshRoster,'BOS',opts).players.length,0);
});
test('direct browser reader deduplicates requests and rejects old feed',async()=>{
 const {reader}=require('../scripts/nba-espn-injury-browser');
 let calls=0;
 const r=reader({fetcher:async()=>{calls++;return new Response(JSON.stringify({timestamp:new Date(Date.now()-1000).toISOString(),injuries:[]}));}});
 const values=await Promise.all([r.load(),r.load()]);assert.ok(values[0]);assert.deepEqual(values[0],values[1]);assert.equal(calls,1);await r.load();assert.equal(calls,1);
 const stale=reader({fetcher:async()=>new Response(JSON.stringify({timestamp:'2020-01-01T00:00:00Z',injuries:[]}))});assert.equal(await stale.load(),null);
});
test('browser identity and team mapping remain aligned with diagnostic source',()=>{
 const fs=require('node:fs'),path=require('node:path');const read=n=>fs.readFileSync(path.join(__dirname,'../scripts',n),'utf8');const probe=read('nba-espn-injury-probe.cjs'),browser=read('nba-espn-injury-browser.js');
 assert.ok(browser.includes(probe.slice(probe.indexOf('function athleteIdentity'),probe.indexOf('function audit'))));assert.ok(browser.includes(probe.slice(probe.indexOf('const teamIds='),probe.indexOf('async function matchTeams'))));
});
