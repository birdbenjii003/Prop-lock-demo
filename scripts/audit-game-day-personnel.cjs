'use strict';
const assert=require('node:assert/strict');
const {createGameDaySource,ROUTES}=require('./prop-lock-game-day-schedule.cjs');
const {createPersonnelSource}=require('./prop-lock-game-day-personnel.cjs');
(async()=>{const gameDaySource=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'}}),p=createPersonnelSource({gameDaySource,env:{PROP_LOCK_PERSONNEL_ENABLED:'true'}}),rows=[];
 for(const sport of Object.keys(ROUTES)){
  const s=await gameDaySource.snapshot({sport}),e=s.events.find(x=>x.pregameScheduleObserved);
  if(!e){rows.push({sport,status:'NO_PREGAME_EVENT',scheduleStatus:s.status});continue;}
  const r=await p.snapshot({sport,eventId:e.eventId});
  rows.push({sport,eventId:e.eventId,status:r.status,reason:r.reason??null,injuries:r.injuries.length,lineupFlags:r.lineupObservations.length,injuryGroups:r.injuryGroupsObserved??null,rosterGroups:r.rosterGroupsObserved??null,injuryFieldPresent:r.injuryFieldPresent??null,rosterFieldPresent:r.rosterFieldPresent??null,issues:r.issues??{},requests:r.requests});
  assert.equal(r.paidRequests,0);assert.equal(r.upcomingAvailabilityVerified,false);assert.equal(r.lineupVerified,false);assert.equal(r.automaticAdjustment,null);
 }
 console.log('GAME_DAY_PERSONNEL_AUDIT',JSON.stringify({rows,paidRequests:0}));
 assert.ok(rows.some(r=>r.status==='EVENT_SUMMARY_PERSONNEL_OBSERVED'),'NO_EVENT_SUMMARY_VERIFIED');
 assert.ok(rows.every(r=>['EVENT_SUMMARY_PERSONNEL_OBSERVED','EVENT_SUMMARY_NO_FRESH_PERSONNEL','NO_PREGAME_EVENT'].includes(r.status)),'EVENT_SUMMARY_SOURCE_WITHHELD');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
