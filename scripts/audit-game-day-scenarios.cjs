'use strict';
const assert=require('node:assert/strict');
const {createGameDaySource}=require('./prop-lock-game-day-schedule.cjs');
const {createWeatherSource}=require('./prop-lock-game-day-weather.cjs');
const {createPersonnelSource}=require('./prop-lock-game-day-personnel.cjs');
const {createScenarioContextSource}=require('./prop-lock-game-day-scenarios.cjs');
(async()=>{const env={PROP_LOCK_GAME_DAY_ENABLED:'true',PROP_LOCK_WEATHER_ENABLED:'true',PROP_LOCK_PERSONNEL_ENABLED:'true',PROP_LOCK_GAME_DAY_SCENARIOS_ENABLED:'true'},gameDaySource=createGameDaySource({env}),weatherSource=createWeatherSource({env,gameDaySource}),personnelSource=createPersonnelSource({env,gameDaySource}),source=createScenarioContextSource({env,gameDaySource,weatherSource,personnelSource}),rows=[];
 for(const sport of ['NCAAF','NBA']){const s=await gameDaySource.snapshot({sport}),e=s.events.find(e=>e.pregameScheduleObserved);if(!e){rows.push({sport,status:'NO_PREGAME_EVENT'});continue;}const r=await source.snapshot({sport,eventId:e.eventId});rows.push({sport,eventId:e.eventId,status:r.status,weather:r.weather?.status??null,weatherReason:r.weather?.reason??null,personnel:r.personnel?.status??null,personnelReason:r.personnel?.reason??null,injuries:r.personnel?.injuries?.length??0,scheduleRequests:r.scheduleRequests,weatherRequests:r.weatherRequests,personnelRequests:r.personnelRequests});assert.equal(r.paidRequests,0);assert.equal(r.automaticAdjustment,null);assert.equal(r.projection_enabled,false);}
 console.log('GAME_DAY_SCENARIO_AUDIT',JSON.stringify({rows,paidRequests:0}));assert.ok(rows.some(r=>r.weather==='KICKOFF_FORECAST_MATCHED'),'NO_MATCHED_LIVE_FORECAST');assert.ok(rows.some(r=>r.injuries>0),'NO_MATCHED_LIVE_PERSONNEL_REPORTS');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
