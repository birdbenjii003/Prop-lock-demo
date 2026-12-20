'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parseWeek,align,probe}=require('../scripts/prop-lock-brain-nfl-calendar.cjs');
const season=2025,week=10,startsAt='2025-11-09T18:00:00Z',observedAt='2025-11-09T15:00:00Z',snapshotAt='2025-11-09T15:04:00Z';
const state=final=>({type:{name:final?'STATUS_FINAL':'STATUS_SCHEDULED',completed:final,state:final?'post':'pre'}});
function raw(w,final=false,date=startsAt){
 const e={id:String(w),date,season:{year:season,type:2},week:{number:w},status:state(final)};
 return {season:{year:season,type:2},week:{number:w},events:[{...e,competitions:[{id:e.id,date,status:state(final),competitors:[{homeAway:'home',team:{id:'1',abbreviation:'CHI'}},{homeAway:'away',team:{id:'2',abbreviation:'DET'}}]}]}]};
}
const args=()=>({current:raw(10),previous:raw(9,true,'2025-11-02T18:00:00Z'),season,week,eventId:'10',teams:['CHI','DET'],startsAt,observedAt,snapshotAt});
test('strict week/event/team match yields candidate only, no verified NFL cutoff',()=>{
 const x=align(args());assert.equal(x.status,'REGULAR_WEEK_ALIGNMENT_OBSERVED');assert.deepEqual(x.nflThroughCandidate,{season:2025,week:9});assert.equal(x.nflThrough,null);assert.equal(x.coverageVerified,false);
});
test('reject season/postseason, duplicate team and event, wrong week',()=>{
 const r=raw(10);r.events[0].season.type=3;assert.equal(parseWeek(r,{season,week}).reason,'EVENT_WEEK_MISMATCH');
 const d=raw(10);d.events.push(structuredClone(d.events[0]));assert.equal(parseWeek(d,{season,week}).reason,'EVENT_IDENTITY_CONFLICT');
 assert.equal(parseWeek(raw(9),{season,week}).reason,'REGULAR_WEEK_SCOPE_UNVERIFIED');
});
test('future or stale source observation, started game, nonfinal prior week and wrong team fail closed',()=>{
 assert.equal(align({...args(),observedAt:'2025-11-09T15:05:00Z'}).reason,'INVALID_OR_STALE_PREGAME_SELECTION');
 assert.equal(align({...args(),observedAt:'2025-11-09T14:00:00Z'}).reason,'INVALID_OR_STALE_PREGAME_SELECTION');
 assert.equal(align({...args(),snapshotAt:startsAt}).reason,'INVALID_OR_STALE_PREGAME_SELECTION');
 assert.equal(align({...args(),previous:raw(9,false,'2025-11-02T18:00:00Z')}).reason,'PREVIOUS_WEEK_NOT_FINAL');
 assert.equal(align({...args(),teams:['CHI','NYG']}).reason,'PREGAME_EVENT_MISMATCH');
 assert.equal(align({...args(),current:raw(10,true)}).reason,'PREGAME_EVENT_MISMATCH');
});
test('probe uses two bounded requests, reports historical source schema only',async()=>{
 const calls=[];const r=await probe({fetcher:async u=>{calls.push(u);const w=Number(new URL(u).searchParams.get('week'));return new Response(JSON.stringify(raw(w,true)));},pause:async()=>{},clock:()=>Date.parse(snapshotAt)});
 assert.equal(r.status,'SOURCE_SCHEMA_OBSERVED');assert.equal(r.requests,2);assert.equal(calls.length,2);assert.equal(r.liveAlignmentVerified,false);assert.equal(r.coverageVerified,false);
});
