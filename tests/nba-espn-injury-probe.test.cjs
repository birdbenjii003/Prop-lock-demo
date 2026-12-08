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
