'use strict';
// Context only: never change numerical estimates.
function scenarioAutoKey(p){
 return p?.source==='imported'&&p.sport==='NFL'&&scenarioGsisId(p)&&/^[A-Z]{2,3}$/.test(p.team||'')?JSON.stringify([p.playerKey,p.name,p.team]):null;
}
function scenarioAutoContextClient(fetcher,parse,clock=Date.now){
 const cache=new Map(),pending=new Map();
 let crosswalk=null,crosswalkPending=null;
 async function get(url,max=2000000){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
   const r=await fetcher(url,{signal:controller.signal,cache:'no-store'});
   if(!r.ok)throw Error('HTTP '+r.status);
   const raw=await r.text();
   if(raw.length>max)throw Error('Response too large');
   return raw;
  }finally{clearTimeout(timer)}
 }
 async function ids(){
  if(crosswalk&&clock()-crosswalk.at<21600000)return crosswalk.value;
  if(!crosswalkPending)crosswalkPending=(async()=>{
   const value=scenarioCrosswalkRows(parse(await get(SCENARIO_CROSSWALK_URL,15000000)));
   if(value.status!=='CROSSWALK_PARSED')throw Error('Crosswalk unavailable');
   crosswalk={at:clock(),value};return value;
  })().finally(()=>{crosswalkPending=null});
  return crosswalkPending;
 }
 async function run(p){
  const result={status:'UNAVAILABLE',identity:null,game:null,forecast:null,checkedAt:clock(),projection_enabled:false};
  try{
   const resolved=scenarioResolveEspnId(p,await ids());
   if(resolved.status!=='CROSSWALK_ID_RESOLVED')return {...result,identity:resolved,reason:resolved.reason};
   const roster=JSON.parse(await get(scenarioRosterUrl(p.team)));
   const identity=scenarioVerifyRosterById(resolved,roster,p,p.team,clock());
   result.identity=identity;
   if(identity.status!=='ID_CORROBORATED')return {...result,reason:identity.reason};
   try{
    result.injury=scenarioInjuryContext(JSON.parse(await get('./data/live/nfl_injuries.json')),identity,p,roster,clock());
   }catch(e){result.injury={status:'UNAVAILABLE',reason:'Published injury snapshot unavailable.'};}
   const game=scenarioUpcomingGame(JSON.parse(await get(scenarioScheduleUrl(clock()))),p.team,clock());
   result.game=game;
   if(!game.game)return {...result,reason:game.reason};
   result.status='TEAM_CONTEXT_CORROBORATED';
   if(game.status==='OUTDOOR_VENUE_MATCHED'){
    try{result.forecast=scenarioKickoffForecast(JSON.parse(await get(scenarioKickoffWeatherUrl(game))),game,clock())}
    catch(e){result.forecast={status:'FORECAST_UNAVAILABLE'};}
   }
   return result;
  }catch(e){return {...result,reason:'External context unavailable: '+String(e.message||e)}}
 }
 function peek(p){
  const key=scenarioAutoKey(p),entry=cache.get(key);
  return entry&&clock()-entry.at<(entry.value.status==='TEAM_CONTEXT_CORROBORATED'?900000:300000)?entry.value:null;
 }
 function load(p){
  const key=scenarioAutoKey(p);
  if(!key)return Promise.resolve({status:'UNAVAILABLE',reason:'Exact hosted NFL identity required',projection_enabled:false});
  const existing=peek(p);if(existing)return Promise.resolve(existing);
  if(pending.has(key))return pending.get(key);
  if(pending.size>=2)return Promise.resolve({status:'BUSY',reason:'Context requests busy; retry shortly',projection_enabled:false});
  const request=run(p).then(value=>{cache.set(key,{at:clock(),value});if(cache.size>50)cache.delete(cache.keys().next().value);return value}).finally(()=>pending.delete(key));
  pending.set(key,request);return request;
 }
 return {peek,load};
}
function scenarioAutoContextText(r){
 if(!r)return 'Checking available player game context…';
 if(r.status!=='TEAM_CONTEXT_CORROBORATED')return (r.reason||'Current player game context unavailable.')+' '+scenarioInjuryContextText(r.injury);
 const g=r.game.game;
 return 'Roster ID corroborated at check time (not kickoff eligibility). '+g.teams.map(t=>t.abbreviation).join(' vs ')+' · '+g.date+' · '+(g.venueName||'Venue unavailable')+'. '+r.game.status+'. '+(r.forecast?.status==='KICKOFF_FORECAST_UNVERIFIED'?'Kickoff forecast: '+r.forecast.temperatureF+'°F, '+r.forecast.windMph+' mph; valid '+r.forecast.validAt+'.':r.forecast?.status||'No applicable outdoor forecast.')+' Third-party context only; no projection adjustment. '+scenarioInjuryContextText(r.injury);
}
