'use strict';
const fs=require('node:fs'),path=require('node:path');
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const registry=require('./nfl-weather-venues.json');
const number=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const base={source:'Open-Meteo',sourceVerified:false,automaticAdjustment:null,observedConditionsVerified:false,attribution:'Weather data by Open-Meteo (CC BY 4.0)',forecast:null};
function loadWeather(dir,snapshotAt,evidence){
 try{
  const file=path.join(dir,'nfl_weather.json'),st=fs.statSync(file);
  if(!st.isFile()||st.size>2000000)throw Error();
  const data=JSON.parse(fs.readFileSync(file,'utf8')),now=timestamp(snapshotAt),at=timestamp(data.fetchedAt);
  if(now===null||at===null||at>now||now-at>6*3600000||data.schemaVersion!==1||data.source!=='Open-Meteo'||data.verification!=='unverified'||data.scheduleFetchedAt!==evidence.schedule.fetchedAt||data.calendarFetchedAt!==evidence.calendar.fetchedAt||at<timestamp(data.scheduleFetchedAt)||at<timestamp(data.calendarFetchedAt)||!Array.isArray(data.rows)||data.rows.length>16||new Set(data.rows.map(r=>r.eventId)).size!==data.rows.length)return {status:'WEATHER_SNAPSHOT_INVALID_OR_STALE'};
  return {status:'WEATHER_SNAPSHOT_CURRENT',rows:data.rows};
 }catch{return {status:'WEATHER_SNAPSHOT_UNAVAILABLE'};}
}
function assessWeather(weather,event,game,snapshotAt){
 const fail=status=>({...base,status});
 if(weather.status!=='WEATHER_SNAPSHOT_CURRENT')return fail(weather.status);
 const now=timestamp(snapshotAt),kickoff=timestamp(event?.kickoff);
 if(now===null||kickoff===null||kickoff<=now||event.state!=='pre'||event.completed===true)return fail('WEATHER_EVENT_NOT_PREGAME');
 const row=weather.rows.find(r=>r.eventId===event.id);
 if(!row||!game||timestamp(row.kickoff)!==kickoff||JSON.stringify(row.teams)!==JSON.stringify(event.teams)||JSON.stringify(row.venue)!==JSON.stringify(event.venue??null)||row.stadiumId!==(game.stadiumId??null)||row.stadiumName!==(game.stadiumName??null))return fail('WEATHER_EVENT_NOT_ALIGNED');
 const venue=Object.hasOwn(registry,game.stadiumName)&&registry[game.stadiumName];
 if(!venue||!game.stadiumId||!venue.names.includes(event.venue?.name))return fail('VENUE_UNRESOLVED');
 if(venue.kind==='OUTDOOR'&&(event.venue.indoor===true||![undefined,null,'outdoors'].includes(game.roof)))return fail('VENUE_CONFLICT');
 if(venue.kind==='FIXED_INDOOR'&&(event.venue.indoor===false||game.roof==='outdoors'))return fail('VENUE_CONFLICT');
 if(venue.kind!=='OUTDOOR')return {...fail(venue.kind),venue:event.venue.name};
 const f=row.forecast,t=timestamp(f?.forecastAt);
 if(row.status!=='FORECAST_AVAILABLE'||t===null||Math.abs(t-kickoff)>3600000||t<now-3600000||!number(f.temperatureF,-100,150)||!number(f.windMph,0,200)||!number(f.precipitationProbability,0,100))return fail('FORECAST_UNAVAILABLE');
 return {...base,status:'KICKOFF_FORECAST_UNVERIFIED',venue:event.venue.name,forecast:{forecastAt:f.forecastAt,temperatureF:f.temperatureF,windMph:f.windMph,precipitationProbability:f.precipitationProbability}};
}
module.exports={loadWeather,assessWeather};
