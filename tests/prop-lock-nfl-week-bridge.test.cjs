'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {alignNflWeek}=require('../scripts/prop-lock-nfl-week-bridge.cjs');
const now='2026-12-20T15:00:00Z',start='2026-12-20T18:00:00Z',old='2026-12-14T02:00:00Z';
const codes='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
const game=(id,kickoff,week,a,b,state='pre')=>({id:String(id),kickoff,season:2026,seasonType:2,week,state,completed:state==='post',teams:[{abbreviation:a,homeAway:'home'},{abbreviation:b,homeAway:'away'}]});
const snap=(events,fetchedAt='2026-12-20T14:30:00Z')=>({schemaVersion:1,sport:'NFL',type:'schedule',source:'ESPN',verification:'unverified',scope:'provider_default_scoreboard',fetchedAt,count:events.length,events});
const event={sport:'NFL',eventId:'987',startsAt:start,teams:['ATL','WSH']},cut={season:2026,week:14};
const current=()=>snap([game(987,start,15,'WSH','ATL')]);
const previous=()=>snap(Array.from({length:16},(_,i)=>game(i+1,old,14,codes[i*2],codes[i*2+1],'post')),'2026-12-15T10:00:00Z');
const run=(e=event,c=cut,s=current(),p=previous(),t=now)=>alignNflWeek(e,c,s,p,t);
test('exact current event and full completed week align without source verification',()=>{
 const c=current(),p=previous(),before=JSON.stringify([c,p]);const r=run(event,cut,c,p);
 assert.equal(r.status,'ALIGNED_SUPPLIED_UNVERIFIED');assert.deepEqual(r.nflThrough,cut);assert.equal(r.cutoffVerified,false);assert.equal(r.eventWeek,15);assert.equal(JSON.stringify([c,p]),before);
});
test('schedule gate withholds missing, stale, future, malformed and mismatched event evidence',()=>{
 assert.equal(alignNflWeek(event,cut,null,previous(),now).reason,'NFL_EVENT_WEEK_ALIGNMENT_REQUIRED');
 assert.equal(run(event,cut,{...current(),fetchedAt:'2026-12-20T08:00:00Z'}).reason,'NFL_SCHEDULE_STALE');
 assert.equal(run(event,cut,{...current(),fetchedAt:'2026-12-20T15:01:00Z'}).reason,'NFL_SCHEDULE_INVALID');
 assert.equal(run({...event,eventId:'999'}).reason,'NFL_SCHEDULE_EVENT_MISMATCH');
 assert.equal(run({...event,teams:['ATL','NYJ']}).reason,'NFL_SCHEDULE_EVENT_MISMATCH');
 assert.equal(run({...event,startsAt:'2026-12-20T19:00:00Z'}).reason,'NFL_SCHEDULE_EVENT_MISMATCH');
 const s=current();delete s.events[0].week;assert.equal(run(event,cut,s).reason,'NFL_REGULAR_SEASON_WEEK_UNAVAILABLE');
});
test('same/future week, preseason, incomplete week, nonfinal and duplicate teams stay withheld',()=>{
 for(const c of [{season:2026,week:15},{season:2026,week:18},{season:2025,week:14}])assert.equal(run(event,c).reason,'NFL_CUTOFF_NOT_BEFORE_EVENT_WEEK');
 const preseason=current();preseason.events[0].seasonType=1;assert.equal(run(event,cut,preseason).reason,'NFL_REGULAR_SEASON_WEEK_UNAVAILABLE');
 assert.equal(run(event,cut,current(),null).reason,'NFL_COMPLETED_WEEK_SCHEDULE_REQUIRED');
 const p=previous();p.events.pop();p.count--;assert.equal(run(event,cut,current(),p).reason,'NFL_COMPLETED_WEEK_COVERAGE_INSUFFICIENT');
 const unfinished=previous();unfinished.events[0].completed=false;assert.equal(run(event,cut,current(),unfinished).reason,'NFL_COMPLETED_WEEK_COVERAGE_INSUFFICIENT');
 const dup=previous();dup.events[1].teams[0].abbreviation=dup.events[0].teams[0].abbreviation;assert.equal(run(event,cut,current(),dup).reason,'NFL_COMPLETED_WEEK_COVERAGE_INSUFFICIENT');
});
