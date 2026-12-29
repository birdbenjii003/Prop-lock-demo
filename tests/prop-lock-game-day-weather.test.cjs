'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWeatherSource,parseForecast,venueMatch}=require('../scripts/prop-lock-game-day-weather.cjs');
const now=Date.parse('2026-12-29T17:00:00Z'),start='2026-12-29T18:30:00Z';
const v={espnVenueId:'7221',name:'Protective Stadium',city:'Birmingham',region:'AL',indoor:false};
const event={eventId:'123',sport:'NCAAF',startsAt:start,state:'SCHEDULED',pregameScheduleObserved:true,venue:v};
const schedule=(e=event)=>({status:'SCOREBOARD_OBSERVED',fetchedAt:new Date(now).toISOString(),events:[e],requests:0});
const forecast={properties:{updateTime:'2026-12-29T16:00:00Z',generatedAt:'2026-12-29T16:30:00Z',periods:[{startTime:'2026-12-29T12:00:00-06:00',endTime:'2026-12-29T13:00:00-06:00',temperature:62,temperatureUnit:'F',windSpeed:'8 mph',windDirection:'N',probabilityOfPrecipitation:{value:20},shortForecast:'Cloudy'}]}};
const input={sport:'NCAAF',eventId:'123'};
const env={PROP_LOCK_WEATHER_ENABLED:'true'};
test('exact stadium tuple and outdoor exposure required',()=>{assert.ok(venueMatch(v));for(const patch of [{city:'Orlando'},{region:'FL'},{indoor:true},{indoor:null},{name:'Other Stadium'},{espnVenueId:null},{espnVenueId:'99'}])assert.equal(venueMatch({...v,...patch}),null);});
test('only a unique, fresh kickoff hour in valid units is accepted',()=>{assert.equal(parseForecast(forecast,Date.parse(start),now).temperatureF,62);for(const patch of [{updateTime:'2026-12-28T00:00:00Z'},{periods:[]},{periods:[forecast.properties.periods[0],forecast.properties.periods[0]]}])assert.equal(parseForecast({properties:{...forecast.properties,...patch}},Date.parse(start),now),null);});
test('two calls, reuse data, no market or prediction; expired evidence is withheld',async()=>{let n=0,t=now;const source=createWeatherSource({env,clock:()=>t,gameDaySource:{snapshot:async()=>schedule()},fetcher:async(url,options)=>{n++;assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');if(n===1){assert.equal(url,'https://api.weather.gov/points/33.528,-86.8092');return new Response(JSON.stringify({properties:{forecastHourly:'https://api.weather.gov/gridpoints/BMX/1,2/forecast/hourly'}}));}return new Response(JSON.stringify(forecast));}});
 const a=await source.snapshot(input);assert.equal(a.status,'KICKOFF_FORECAST_OBSERVED');assert.equal(a.requests,2);assert.equal(a.weatherObserved,false);assert.equal(a.automaticAdjustment,null);assert.equal(a.paidRequests,0);
 const b=await source.snapshot(input);assert.equal(b.requests,0);assert.equal(b.cacheHit,true);assert.equal(n,2);t+=600001;assert.equal((await source.snapshot(input)).reason,'FRESH_PREGAME_EVENT_REQUIRED');assert.equal(n,2);
});
test('no calls for opaque location, indoor, wrong event or disabled source',async()=>{let n=0;const f=async()=>{n++;throw Error('unexpected');};for(const [e,reason] of [[{...event,venue:{...v,indoor:true}},'SOURCE_REPORTS_INDOOR'],[{...event,venue:{...v,name:'Unknown'}},'VENUE_COORDINATES_OR_EXPOSURE_NOT_REVIEWED'],[{...event,eventId:'999'},'FRESH_PREGAME_EVENT_REQUIRED']]){const s=createWeatherSource({env,clock:()=>now,fetcher:f,gameDaySource:{snapshot:async()=>schedule(e)}});assert.equal((await s.snapshot(input)).reason,reason);}const off=createWeatherSource({env:{},fetcher:f});assert.equal((await off.snapshot(input)).reason,'WEATHER_NOT_CONFIGURED');assert.equal(n,0);});
test('reject untrusted grid URL and stop on 429',async()=>{for(const [res,reason] of [[()=>new Response(JSON.stringify({properties:{forecastHourly:'https://example.org'}})),'INVALID_NWS_GRID_LINK'],[()=>new Response('',{status:429}),'WEATHER_ACCESS_OR_RATE_LIMIT']]){let n=0;const s=createWeatherSource({env,clock:()=>now,gameDaySource:{snapshot:async()=>schedule()},fetcher:async()=>{n++;return res();}});assert.equal((await s.snapshot(input)).reason,reason);assert.equal(n,1);if(reason.includes('RATE')){const b=await s.snapshot(input);assert.equal(b.requests,0);assert.equal(n,1);}}});

test('nine retained NFL outdoor venue identities are matched without any network or paid API',()=>{
 const {VENUES}=require('../scripts/prop-lock-game-day-weather.cjs'),ids=['3806','3933','3937','3673','3752','3814','3948','3839','3622'];
 assert.equal(new Set(VENUES.map(x=>x.espnVenueId)).size,VENUES.length);
 for(const id of ids){const x=VENUES.find(v=>v.espnVenueId===id);assert.ok(x?.identityEvidence?.endsWith('4a5b35241d25cd8609c2478690bd2d93f6c5bce1'));assert.ok(Number.isFinite(x.lat)&&Number.isFinite(x.lon));assert.equal(venueMatch({...x,indoor:false}),x);for(const patch of [{indoor:true},{indoor:null},{city:'Wrong'},{region:'ZZ'},{name:'Wrong'}])assert.equal(venueMatch({...x,indoor:false,...patch}),null);}
});

test('remaining eleven NFL open-field stadiums match retained IDs; relocations are time bounded',()=>{
 const {VENUES}=require('../scripts/prop-lock-game-day-weather.cjs');
 const ids=['3738','3679','3719','3628','3874','4738','3798','3712','11938','3810','3886'];
 assert.equal(new Set(VENUES.map(x=>x.espnVenueId)).size,VENUES.length);
 for(const id of ids){const v=VENUES.find(x=>x.espnVenueId===id);assert.ok(v?.identityEvidence?.includes('/06cd1d2f28f2345e770a4c52726ee621e37c91b1/'));assert.equal(venueMatch({...v,indoor:false},start),v);assert.equal(venueMatch({...v,indoor:true},start),null);assert.equal(venueMatch({...v,indoor:false,city:'Wrong'},start),null);}
 for(const id of ['3712','3810']){const v=VENUES.find(x=>x.espnVenueId===id);assert.equal(venueMatch({...v,indoor:false},'2027-09-01T17:00:00Z'),null);}
 const newHighmark=VENUES.find(x=>x.espnVenueId==='11938');assert.equal(venueMatch({...newHighmark,indoor:false},'2025-12-29T18:00:00Z'),null);
});
test('independent venue evidence prevents outdoor forecasts for SoFi despite ESPN indoor false',async()=>{
 let calls=0;const venue={espnVenueId:'7065',name:'SoFi Stadium',city:'Inglewood',region:'CA',indoor:false};
 const source=createWeatherSource({env,clock:()=>now,gameDaySource:{snapshot:async()=>schedule({...event,sport:'NFL',venue})},fetcher:async()=>{calls++;throw Error('no request allowed');}});
 const r=await source.snapshot({sport:'NFL',eventId:'123'});assert.equal(r.status,'OUTDOOR_WEATHER_NOT_APPLIED');assert.equal(r.reason,'REVIEWED_FIXED_ROOF');assert.equal(r.requests,0);assert.equal(calls,0);
});
