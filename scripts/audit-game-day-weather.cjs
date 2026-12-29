'use strict';
const assert=require('node:assert/strict');
const {createGameDaySource}=require('./prop-lock-game-day-schedule.cjs');
const {createWeatherSource,venueMatch}=require('./prop-lock-game-day-weather.cjs');
(async()=>{
 const gameDaySource=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'}}),weather=createWeatherSource({gameDaySource,env:{PROP_LOCK_WEATHER_ENABLED:'true'}});
 const s=await gameDaySource.snapshot({sport:'NCAAF'});assert.ok(['SCOREBOARD_OBSERVED','NO_EVENTS_REPORTED'].includes(s.status));
 const rows=[];for(const e of s.events.filter(x=>x.pregameScheduleObserved).slice(0,8)){
  const r=await weather.snapshot({sport:'NCAAF',eventId:e.eventId});rows.push({eventId:e.eventId,venue:e.venue,eligible:!!venueMatch(e.venue,e.startsAt),status:r.status,reason:r.reason??null,requests:r.requests,forecast:r.forecast??null});
  assert.equal(r.paidRequests,0);assert.equal(r.automaticAdjustment,null);
 }
 console.log('GAME_DAY_WEATHER_AUDIT',JSON.stringify({date:s.date,rows,paidRequests:0}));
 assert.ok(rows.some(r=>r.status==='KICKOFF_FORECAST_OBSERVED'),'NO_LIVE_KICKOFF_FORECAST_VERIFIED');
 assert.ok(rows.filter(r=>r.eligible).every(r=>r.status==='KICKOFF_FORECAST_OBSERVED'),'ELIGIBLE_VENUE_FORECAST_WITHHELD');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
