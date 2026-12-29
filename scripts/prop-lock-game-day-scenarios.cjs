'use strict';
// Game-day evidence is additive to Scenario research, never an uncalibrated adjustment.
const {ROUTES}=require('./prop-lock-game-day-schedule.cjs');
const TTL=600000,flags={paidRequests:0,projection_enabled:false,calibrationVerified:false,marketLineVerified:false,currentRosterVerified:false,upcomingAvailabilityVerified:false,lineupVerified:false,automaticAdjustment:null};
const fail=(reason,extra={})=>({status:'UNAVAILABLE',reason,...flags,...extra});
const id=x=>typeof x==='string'&&/^[1-9]\d{0,11}$/.test(x);
const ts=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const fresh=(x,t)=>Number.isFinite(ts(x))&&ts(x)<=t&&t-ts(x)<TTL;
function match(r,e,t){
 return r?.sport===e.sport&&r.eventId===e.eventId&&ts(r.startsAt)===ts(e.startsAt)&&fresh(r.scheduleFetchedAt,t)&&fresh(r.fetchedAt,t)&&Number.isFinite(ts(r.expiresAt))&&ts(r.expiresAt)>t;
}
function createScenarioContextSource({gameDaySource,weatherSource,personnelSource,env=process.env,clock=Date.now}={}){
 const enabled=()=>env.PROP_LOCK_GAME_DAY_SCENARIOS_ENABLED==='true'&&gameDaySource.enabled();
 async function snapshot(input){
  if(!enabled())return fail('GAME_DAY_SCENARIOS_NOT_CONFIGURED');
  if(!input||Object.keys(input).length!==2||!Object.hasOwn(ROUTES,input.sport)||!id(input.eventId))return fail('INVALID_SCENARIO_EVENT_SELECTION');
  const s=await gameDaySource.snapshot({sport:input.sport}),now=clock(),e=s.events?.find(x=>x.eventId===input.eventId);
  if(!e||s.status!=='SCOREBOARD_OBSERVED'||!fresh(s.fetchedAt,now)||e.state!=='SCHEDULED'||!e.pregameScheduleObserved||ts(e.startsAt)<=now)return fail('FRESH_PREGAME_EVENT_REQUIRED',{scheduleRequests:s.requests??0});
  const request={sport:input.sport,eventId:input.eventId};
  // The sources re-use the already retrieved schedule and independently enforce their budgets.
  const [w,p]=await Promise.all([weatherSource.snapshot(request),personnelSource.snapshot(request)]);
  const t=clock(),identity={sport:input.sport,eventId:e.eventId,startsAt:e.startsAt,homeTeamId:e.home.espnTeamId,awayTeamId:e.away.espnTeamId,home:e.home,away:e.away,venue:e.venue,scheduleFetchedAt:s.fetchedAt};
  const usage={scheduleRequests:(s.requests??0)+(w.scheduleRequests??0)+(p.scheduleRequests??0),weatherRequests:w.requests??0,personnelRequests:p.requests??0};
  if(ts(e.startsAt)<=t||!fresh(s.fetchedAt,t))return fail('SCENARIO_EVIDENCE_EXPIRED',{...identity,...usage});
  const weatherMatched=w.status==='KICKOFF_FORECAST_OBSERVED'&&match(w,e,t)&&w.venue?.espnVenueId===e.venue?.espnVenueId&&e.venue?.indoor===false;
  const personnelMatched=['EVENT_SUMMARY_PERSONNEL_OBSERVED','EVENT_SUMMARY_NO_FRESH_PERSONNEL'].includes(p.status)&&match(p,e,t)&&p.homeTeamId===identity.homeTeamId&&p.awayTeamId===identity.awayTeamId;
  const weather=weatherMatched?{status:'KICKOFF_FORECAST_MATCHED',forecast:w.forecast,coordinates:w.coordinates,source:w.source,fetchedAt:w.fetchedAt,expiresAt:w.expiresAt}: {status:'NOT_APPLIED',reason:w.status==='KICKOFF_FORECAST_OBSERVED'?'WEATHER_EVENT_CONFLICT_OR_EXPIRED':w.reason??w.status};
  const personnel=personnelMatched?{status:p.status,reason:p.reason,injuries:p.injuries,lineupObservations:p.lineupObservations,issues:p.issues,source:p.source,fetchedAt:p.fetchedAt,expiresAt:p.expiresAt}:{status:'UNKNOWN',reason:['EVENT_SUMMARY_PERSONNEL_OBSERVED','EVENT_SUMMARY_NO_FRESH_PERSONNEL'].includes(p.status)?'PERSONNEL_EVENT_CONFLICT_OR_EXPIRED':p.reason??p.status,injuries:[],lineupObservations:[]};
  return {status:'GAME_DAY_SCENARIO_EVIDENCE_ONLY',...identity,weather,personnel,...usage,...flags};
 }
 return {enabled,snapshot};
}
function attachProviderScenario(result,snapshot,context,now){
 const s=snapshot?.scheduleReview;
 if(result?.status!=='PROVIDER_HISTORICAL_RESEARCH'||context?.status!=='GAME_DAY_SCENARIO_EVIDENCE_ONLY'||s?.status!=='INDEPENDENT_SCHEDULE_MATCH'||s.source!=='ESPN'||s.sport!=='NBA'||context.sport!==s.sport||context.eventId!==s.eventId||context.homeTeamId!==s.espnHomeId||context.awayTeamId!==s.espnAwayId||ts(s.startsAt)!==ts(context.startsAt)||!fresh(s.fetchedAt,now)||!fresh(context.scheduleFetchedAt,now)||ts(context.startsAt)<=now)return result;
 return {...result,rows:result.rows.map((row,i)=>{
  const m=snapshot.markets[i],pid=/^nba:([1-9]\d{0,11})$/.exec(m?.historicalIdentity?.playerKey??'')?.[1];
  if(!m||row.id!=='market-'+i||!pid||m.rosterEvidence?.status!=='ROSTER_ID_AND_NAME_CORROBORATED'||m.historicalIdentity?.status!=='HISTORICAL_CANDIDATE_ONLY')return row;
  const team=m.providerTeamId===m.providerHomeId&&m.providerOpponentId===m.providerAwayId?s.espnHomeId:m.providerTeamId===m.providerAwayId&&m.providerOpponentId===m.providerHomeId?s.espnAwayId:null;if(!id(team))return row;
  const p=context.personnel,w=context.weather;
  const name=m.playerName?.trim().toLowerCase(),personnelFresh=fresh(p.fetchedAt,now)&&ts(p.expiresAt)>now;
  const exact=(p.injuries??[]).filter(a=>a.athleteId===pid),matching=exact.length===1&&exact[0].teamId===team&&exact[0].name?.trim().toLowerCase()===name;
  const report=personnelFresh&&matching?exact[0]:null;
  const lineup=personnelFresh?(p.lineupObservations??[]).filter(a=>a.athleteId===pid&&a.teamId===team&&a.name?.trim().toLowerCase()===name):[];
  return {...row,scenarioContext:{status:'GAME_DAY_SCENARIO_EVIDENCE_ONLY',eventId:context.eventId,startsAt:context.startsAt,weather:w.status==='KICKOFF_FORECAST_MATCHED'&&fresh(w.fetchedAt,now)&&ts(w.expiresAt)>now?w:{status:'NOT_APPLIED',reason:w.status==='KICKOFF_FORECAST_MATCHED'?'WEATHER_EVIDENCE_EXPIRED':w.reason},playerReport:report,playerReportStatus:report?'REPORT_MATCHED_NOT_CLEARANCE':personnelFresh&&exact.length?'PERSONNEL_IDENTITY_CONFLICT':'NO_MATCHED_FRESH_REPORT_NOT_CLEARANCE',lineupObservation:lineup.length===1?lineup[0]:null,...flags}};
 })};
}
module.exports={createScenarioContextSource,attachProviderScenario};
