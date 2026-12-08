'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {audit,fetchInjuries}=require('../scripts/nba-espn-injury-probe.cjs');
const now=Date.parse('2026-12-08T12:00:00Z');
const roster={players:[{id:'123',name:'Fixture Player',team:'BOS'}]};
const row={athlete:{id:'123',displayName:'Fixture Player'},status:'Out',date:'2026-12-08T11:30:00Z'};
test('observed schema is diagnostic only, not game-specific availability',()=>{const x=audit({injuries:[{injuries:[row]}]},roster,{now});assert.equal(x.status,'DIAGNOSTIC_RESPONSE_OBSERVED');assert.equal(x.matchedRoster,1);assert.equal(x.publicationEnabled,false);assert.equal(x.gameSpecificAvailabilityVerified,false);});
test('stale, future, duplicate and missing evidence explicitly counted',()=>{const x=audit({injuries:[{injuries:[row,{...row,date:'2026-12-07T12:00:00Z',athlete:{...row.athlete,displayName:'Wrong Name'}},{...row,date:'2026-12-09T12:00:00Z'},{athlete:{},date:'unknown'}]}]},roster,{now});assert.equal(x.staleDates,1);assert.equal(x.futureDates,1);assert.equal(x.duplicateIds,2);assert.equal(x.nameConflicts,1);assert.equal(x.missingDates,1);assert.equal(x.invalidIds,1);assert.equal(x.missingStatuses,1);});
test('invalid group or HTTP response remains unavailable',async()=>{assert.equal(audit({injuries:[{}]},roster,{now}).status,'UNRECOGNIZED_SCHEMA');await assert.rejects(fetchInjuries({fetcher:async()=>new Response('',{status:403})}),/INJURY_HTTP_403/);});
