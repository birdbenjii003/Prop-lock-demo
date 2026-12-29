'use strict';
// NWS forecast only, not observed on-field conditions. Exact venue tuple, no city fallback.
const {ROUTES}=require('./prop-lock-game-day-schedule.cjs');
const ROOT='https://api.weather.gov',TTL=600000,MAX_BYTES=2*1024*1024;
const VENUES=[
 {espnVenueId:'7221',name:'Protective Stadium',city:'Birmingham',region:'AL',lat:33.528,lon:-86.8092,source:'https://s3.amazonaws.com/sidearm.sites.theamerican.sidearmsports.com/documents/2024/9/2/UAB.pdf',exposure:'FIXED_OUTDOOR'},
 {espnVenueId:'4013',name:'Camping World Stadium',city:'Orlando',region:'FL',lat:28.5389,lon:-81.4028,source:'https://en.wikipedia.org/wiki/Camping_World_Stadium',exposure:'FIXED_OUTDOOR'},
 // Reviewed against retained ESPN Week 16 venue IDs and independently located stadiums.
 {"espnVenueId":"3806","name":"Lincoln Financial Field","city":"Philadelphia","region":"PA","lat":39.9008,"lon":-75.1675,"source":"https://en.wikipedia.org/wiki/Lincoln_Financial_Field","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3933","name":"Soldier Field","city":"Chicago","region":"IL","lat":41.8623,"lon":-87.6167,"source":"https://en.wikipedia.org/wiki/Soldier_Field","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3937","name":"Empower Field at Mile High","city":"Denver","region":"CO","lat":39.7439,"lon":-105.02,"source":"https://en.wikipedia.org/wiki/Empower_Field_at_Mile_High","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3673","name":"Lumen Field","city":"Seattle","region":"WA","lat":47.5952,"lon":-122.3316,"source":"https://en.wikipedia.org/wiki/Lumen_Field","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3752","name":"Acrisure Stadium","city":"Pittsburgh","region":"PA","lat":40.4467,"lon":-80.0158,"source":"https://en.wikipedia.org/wiki/Acrisure_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3814","name":"M&T Bank Stadium","city":"Baltimore","region":"MD","lat":39.2781,"lon":-76.6228,"source":"https://en.wikipedia.org/wiki/M%26T_Bank_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3948","name":"Hard Rock Stadium","city":"Miami Gardens","region":"FL","lat":25.9581,"lon":-80.2389,"source":"https://en.wikipedia.org/wiki/Hard_Rock_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3839","name":"MetLife Stadium","city":"East Rutherford","region":"NJ","lat":40.8136,"lon":-74.0744,"source":"https://en.wikipedia.org/wiki/MetLife_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 {"espnVenueId":"3622","name":"Arrowhead Stadium","city":"Kansas City","region":"MO","lat":39.0489,"lon":-94.4839,"source":"https://en.wikipedia.org/wiki/Arrowhead_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/commit/4a5b35241d25cd8609c2478690bd2d93f6c5bce1"},
 // Additional current stadium identities from the retained completed-week archive.
 {"espnVenueId":"3738","name":"Gillette Stadium","city":"Foxborough","region":"MA","lat":42.091,"lon":-71.264,"source":"https://en.wikipedia.org/wiki/Gillette_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"3679","name":"Huntington Bank Field","city":"Cleveland","region":"OH","lat":41.5061,"lon":-81.6994,"source":"https://en.wikipedia.org/wiki/Huntington_Bank_Field","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"3719","name":"Northwest Stadium","city":"Landover","region":"MD","lat":38.9078,"lon":-76.8644,"source":"https://en.wikipedia.org/wiki/Northwest_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"3628","name":"Bank of America Stadium","city":"Charlotte","region":"NC","lat":35.2258,"lon":-80.8528,"source":"https://en.wikipedia.org/wiki/Bank_of_America_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"3874","name":"Paycor Stadium","city":"Cincinnati","region":"OH","lat":39.095,"lon":-84.516,"source":"https://en.wikipedia.org/wiki/Paycor_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"4738","name":"Levi's Stadium","city":"Santa Clara","region":"CA","lat":37.403,"lon":-121.97,"source":"https://en.wikipedia.org/wiki/Levi%27s_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"3798","name":"Lambeau Field","city":"Green Bay","region":"WI","lat":44.5014,"lon":-88.0622,"source":"https://en.wikipedia.org/wiki/Lambeau_Field","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"},
 {"espnVenueId":"3712","name":"EverBank Stadium","city":"Jacksonville","region":"FL","lat":30.3239,"lon":-81.6375,"source":"https://en.wikipedia.org/wiki/EverBank_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json","validBefore":"2027-03-01"},
 {"espnVenueId":"11938","name":"Highmark Stadium","city":"Orchard Park","region":"NY","lat":42.7731,"lon":-78.7922,"source":"https://en.wikipedia.org/wiki/Highmark_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json","validFrom":"2026-06-23"},
 {"espnVenueId":"3810","name":"Nissan Stadium","city":"Nashville","region":"TN","lat":36.1664,"lon":-86.7714,"source":"https://en.wikipedia.org/wiki/Nissan_Stadium_%28Nashville%29","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json","validBefore":"2027-03-01"},
 {"espnVenueId":"3886","name":"Raymond James Stadium","city":"Tampa","region":"FL","lat":27.9758,"lon":-82.5033,"source":"https://en.wikipedia.org/wiki/Raymond_James_Stadium","exposure":"FIXED_OUTDOOR","identityEvidence":"https://github.com/birdbenjii003/Prop-lock-demo/blob/06cd1d2f28f2345e770a4c52726ee621e37c91b1/data/live/nfl_completed_weeks.json"}
];
const COVERED=[{espnVenueId:'7065',name:'SoFi Stadium',city:'Inglewood',region:'CA',source:'https://www.sofistadium.com/plan-your-visit/a-z-guide'}];
const flags={paidRequests:0,projection_enabled:false,automaticAdjustment:null,contextVerified:false,weatherObserved:false};
const fail=(reason,extra={})=>({status:'UNAVAILABLE',reason,...flags,requests:0,...extra});
const time=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const fresh=(x,now,ttl)=>Number.isFinite(time(x))&&time(x)<=now&&now-time(x)<ttl;
const key=x=>typeof x==='string'?x.trim().toLowerCase():'';
function venueMatch(v,startsAt){
 if(!v||!/^\d{1,12}$/.test(v.espnVenueId??'')||v.indoor!==false)return null;
 return VENUES.find(x=>x.espnVenueId===v.espnVenueId&&key(x.name)===key(v.name)&&key(x.city)===key(v.city)&&key(x.region)===key(v.region)&&(!x.validBefore||typeof startsAt==='string'&&startsAt.slice(0,10)<x.validBefore)&&(!x.validFrom||typeof startsAt==='string'&&startsAt.slice(0,10)>=x.validFrom))??null;
}
function parseForecast(payload,start,now){
 const p=payload?.properties;
 if(!p||!fresh(p.updateTime,now,12*3600000)||!fresh(p.generatedAt,now,12*3600000)||!Array.isArray(p.periods)||p.periods.length>200)return null;
 const rows=p.periods.filter(x=>time(x.startTime)<=start&&time(x.endTime)>start);
 if(rows.length!==1)return null;
 const x=rows[0],pop=x.probabilityOfPrecipitation?.value;
 if(time(x.endTime)-time(x.startTime)!==3600000||x.temperatureUnit!=='F'||!Number.isFinite(x.temperature)||x.temperature<-100||x.temperature>160||typeof x.windSpeed!=='string'||!/^\d{1,3}(?: to \d{1,3})? mph$/.test(x.windSpeed)||typeof x.windDirection!=='string'||!/^(N|NNE|NE|ENE|E|ESE|SE|SSE|S|SSW|SW|WSW|W|WNW|NW|NNW|VRB|CALM)$/.test(x.windDirection))return null;
 if(pop!==null&&pop!==undefined&&(!Number.isFinite(pop)||pop<0||pop>100))return null;
 return {startTime:x.startTime,endTime:x.endTime,temperatureF:x.temperature,windSpeed:x.windSpeed,windDirection:x.windDirection,precipitationProbabilityPct:pop??null,shortForecast:typeof x.shortForecast==='string'?x.shortForecast.slice(0,160):null,forecastUpdatedAt:p.updateTime,forecastGeneratedAt:p.generatedAt};
}
function createWeatherSource({gameDaySource,env=process.env,fetcher=globalThis.fetch,clock=Date.now}={}){
 const enabled=()=>env.PROP_LOCK_WEATHER_ENABLED==='true';const cache=new Map(),points=new Map(),attempts=[],busy=new Set();let blockedUntil=0;
 async function get(url,onRequest){
  const now=clock();while(attempts.length&&now-attempts[0]>=TTL)attempts.shift();
  if(now<blockedUntil||attempts.length>=8)throw Error('WEATHER_LOCAL_BUDGET');
  attempts.push(now);onRequest();
  const r=await fetcher(url,{headers:{Accept:'application/geo+json','User-Agent':'PropLockPersonalResearch/1.0 (private research)'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
  if(r.status===403||r.status===429){blockedUntil=now+TTL;throw Error('WEATHER_ACCESS_OR_RATE_LIMIT');}
  if(!r.ok)throw Error('WEATHER_HTTP_'+r.status);if(!r.body)throw Error('WEATHER_EMPTY_BODY');
  const reader=r.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>MAX_BYTES){await reader.cancel();throw Error('WEATHER_RESPONSE_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 async function snapshot(input){
  if(!enabled())return fail('WEATHER_NOT_CONFIGURED');
  if(!input||Object.keys(input).length!==2||!Object.hasOwn(ROUTES,input.sport)||typeof input.eventId!=='string'||!/^\d{1,12}$/.test(input.eventId))return fail('INVALID_WEATHER_SELECTION');
  const s=await gameDaySource.snapshot({sport:input.sport}),now=clock(),scheduleRequests=s.requests??0,e=s.events?.find(x=>x.eventId===input.eventId);
  const base={sport:input.sport,eventId:input.eventId,scheduleRequests};
  if(!e||s.status!=='SCOREBOARD_OBSERVED'||!fresh(s.fetchedAt,now,TTL)||e.state!=='SCHEDULED'||!e.pregameScheduleObserved||time(e.startsAt)<=now)return fail('FRESH_PREGAME_EVENT_REQUIRED',base);
  const identity={...base,startsAt:e.startsAt,venue:e.venue,scheduleFetchedAt:s.fetchedAt};
  if(e.venue?.indoor===true)return {...fail('SOURCE_REPORTS_INDOOR',identity),status:'OUTDOOR_WEATHER_NOT_APPLIED'};
  const covered=COVERED.find(x=>x.espnVenueId===e.venue?.espnVenueId&&key(x.name)===key(e.venue.name)&&key(x.city)===key(e.venue.city)&&key(x.region)===key(e.venue.region));
  if(covered)return {...fail('REVIEWED_FIXED_ROOF',identity),status:'OUTDOOR_WEATHER_NOT_APPLIED',roofSource:covered.source};
  const v=venueMatch(e.venue,e.startsAt);if(!v)return fail('VENUE_COORDINATES_OR_EXPOSURE_NOT_REVIEWED',identity);
  const k=v.lat+','+v.lon,old=cache.get(k);
  function render(payload,at,requests,cacheHit){
   const t=clock();if(t-at>=TTL||t<at||!fresh(s.fetchedAt,t,TTL)||time(e.startsAt)<=t)return fail('EVIDENCE_EXPIRED', {...identity,requests});
   const forecast=parseForecast(payload,time(e.startsAt),t);
   return forecast?{status:'KICKOFF_FORECAST_OBSERVED',...identity,coordinates:{latitude:v.lat,longitude:v.lon,source:v.source,identityEvidence:v.identityEvidence??null,exposure:v.exposure},forecast,source:'NWS_HOURLY_FORECAST',fetchedAt:new Date(at).toISOString(),expiresAt:new Date(at+TTL).toISOString(),requests,cacheHit,...flags}:fail('NO_VALID_KICKOFF_FORECAST',{...identity,requests});
  }
  if(old&&now>=old.at&&now-old.at<TTL)return render(old.payload,old.at,0,true);
  if(busy.has(k))return fail('WEATHER_REQUEST_IN_PROGRESS',identity);
  busy.add(k);let requests=0;
  try{
   let p=points.get(k);if(!p||now<p.at||now-p.at>=86400000){
    const q=await get(ROOT+'/points/'+k,()=>requests++),url=q.properties?.forecastHourly;
    if(typeof url!=='string'||!/^https:\/\/api\.weather\.gov\/gridpoints\/[A-Z]{3}\/-?\d{1,4},-?\d{1,4}\/forecast\/hourly$/.test(url))return fail('INVALID_NWS_GRID_LINK',{...identity,requests});
    p={url,at:clock()};points.set(k,p);
   }
   const payload=await get(p.url,()=>requests++),at=clock();const result=render(payload,at,requests,false);
   if(result.status==='KICKOFF_FORECAST_OBSERVED')cache.set(k,{payload,at});return result;
  }catch(e){return fail(/^WEATHER_/.test(e.message)?e.message:'WEATHER_REQUEST_FAILED',{...identity,requests});}finally{busy.delete(k);}
 }
 return {enabled,snapshot};
}
module.exports={createWeatherSource,parseForecast,venueMatch,VENUES};
