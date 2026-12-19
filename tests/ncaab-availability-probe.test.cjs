'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scheduled,roster,injuries,eventSummary,probe}=require('../scripts/ncaab-availability-probe.cjs');
const now=Date.parse('2026-12-19T15:00:00Z'),date='2026-12-19',start='2026-12-19T20:00:00.000Z';
const status={type:{state:'pre',name:'STATUS_SCHEDULED',completed:false}};
const c={id:'100',date:start,status,competitors:[{homeAway:'home',team:{id:'1'}},{homeAway:'away',team:{id:'2'}}]};
const e={id:'100',date:start,status,competitions:[c]},event={gameId:'100',start,home:'1',away:'2'};
const raw={team:{id:'1'},athletes:[{id:'12',displayName:'Example'}]};
test('scheduled event has strict identities, time and status',()=>{
 assert.deepEqual(scheduled({events:[e]},{date,now}).games,[event]);
 assert.equal(scheduled({events:[e,e]},{date,now}).status,'EVENT_IDENTITY_CONFLICT');
 assert.equal(scheduled({events:[e]},{date,now:Date.parse(start)}).games.length,0);
 assert.equal(scheduled({events:[{...e,status:{type:{state:'in',completed:false}}}]},{date,now}).games.length,0);
});
test('roster requires exact team and unique IDs; membership is not availability',()=>{
 const r=roster(raw,'1');assert.equal(r.status,'ROSTER_IDENTITY_OBSERVED');assert.equal(r.confirmedAvailable,false);
 assert.equal(roster(raw,'2').status,'ROSTER_UNVERIFIED');
 assert.equal(roster({...raw,athletes:[...raw.athletes,...raw.athletes]},'1').status,'ROSTER_UNVERIFIED');
 assert.equal(roster({...raw,athletes:[{items:raw.athletes}]},'1').status,'ROSTER_IDENTITY_OBSERVED');
});
test('injury probe never equates empty list, identity or dated report to healthy or fresh',()=>{
 const r=injuries({injuries:[{team:{id:'1'},injuries:[{athlete:{id:'12'},status:'Out',date:'2026-12-18'}]}]},[roster(raw,'1')]);
 assert.equal(r.exactRosterMatches,1);assert.equal(r.verifiedFresh,false);assert.equal(r.verifiedComplete,false);
 assert.equal(injuries({injuries:[]}).verifiedComplete,false);assert.equal(injuries(null).status,'INJURY_SCHEMA_UNVERIFIED');
});
test('event summary never confirms starters and rejects wrong team or game',()=>{
 assert.equal(eventSummary({header:{id:'100',competitions:[c]}},event).matched,true);
 assert.equal(eventSummary({header:{id:'100',competitions:[c]}},event).confirmedLineup,false);
 assert.equal(eventSummary({header:{id:'101',competitions:[c]}},event).matched,false);
});
test('live probe bounded for missing or successful sources, with no production claims',async()=>{
 let seen=[];const result=await probe({clock:()=>now,pause:async()=>{},fetcher:async url=>{seen.push(url);return new Response(JSON.stringify(url.includes('scoreboard')?{events:[e]}:url.includes('roster')?raw:url.includes('summary')?{header:{id:'100',competitions:[c]}}:{injuries:[]}),{status:200});}});
 assert.equal(result.requests,5);assert.equal(result.availabilityVerified,false);assert.equal(result.productionEnabled,false);assert.ok(seen.every(s=>s.startsWith('https://site.api.espn.com/')));
 const no=await probe({clock:()=>now,pause:async()=>{},fetcher:async()=>new Response('{}',{status:404})});assert.equal(no.requests,3);assert.equal(no.event,null);assert.equal(no.injury.status,'INJURY_SCHEMA_UNVERIFIED');
});
