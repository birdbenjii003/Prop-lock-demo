'use strict';
// Game-day evidence is additive to Scenario research, never an uncalibrated adjustment.
const {ROUTES,dayET}=require('./prop-lock-game-day-schedule.cjs');
const TTL=600000,flags={paidRequests:0,projection_enabled:false,calibrationVerified:false,marketLineVerified:false,currentRosterVerified:false,upcomingAvailabilityVerified:false,lineupVerified:false,automaticAdjustment:null};
const fail=(reason,extra={})=>({status:'UNAVAILABLE',reason,...flags,...extra});
const id=x=>typeof x==='string'&&/^[1-9]\d{0,11}$/.test(x);
const ts=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const fresh=(x,t)=>Number.isFinite(ts(x))&&ts(x)<=t&&t-ts(x)<TTL;
function match(r,e,t){
 return r?.sport===e.sport&&r.eventId===e.eventId&&ts(r.startsAt)===ts(e.startsAt)&&fresh(r.scheduleFetchedAt,t)&&fresh(r.fetchedAt,t)&&Number.isFinite(ts(r.expiresAt))&&ts(r.expiresAt)>t;
}

// Official report pages are provenance links, not proof that a supplied transcription is authentic.
// The private operator may supply a reviewed, matchup-specific report without a network request.
const COLLEGE_REPORTS={
 NCAAF:{
  'https://theacc.com/sports/2025/8/28/availability-reporting-football.aspx':120,
  'https://www.secsports.com/fbreports':90,
  'https://big12sports.com/sports/2025/8/14/FBreporting.aspx':90,
  'https://bigten.org/sports/2026/9/10/FB_Availability_Reports.aspx':120,
  'https://collegefootballplayoff.com/sports/2026/12/8/reports':90
 },
 NCAAB:{
  'https://theacc.com/sports/2025/12/29/availability-reporting-mbb.aspx':120,
  'https://www.secsports.com/mbbreports':120,
  'https://big12sports.com/sports/2026/1/1/MBBreporting.aspx':90
 }
};
const textName=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f]/.test(x);
const reportUnknown=reason=>({status:'UNKNOWN',reason,entries:[],paidRequests:0,reportContentIndependentlyVerified:false,playerIdentityVerified:false,lineupVerified:false,automaticAdjustment:null});
function reviewedCollegeReport(raw,e,now){
 const allowed=COLLEGE_REPORTS[e.sport];
 if(!allowed)return reportUnknown('SPORT_NOT_SUPPORTED');
 if(!raw)return reportUnknown('NO_LOCAL_REVIEWED_REPORT');
 if(typeof raw!=='string'||Buffer.byteLength(raw)>128*1024)return reportUnknown('INVALID_LOCAL_REPORT');
 let reports;try{reports=JSON.parse(raw);}catch{return reportUnknown('INVALID_LOCAL_REPORT');}
 if(!Array.isArray(reports)||reports.length>50)return reportUnknown('INVALID_LOCAL_REPORT');
 const candidates=reports.filter(r=>r?.sport===e.sport&&r.eventId===e.eventId);
 if(candidates.length!==1)return reportUnknown(candidates.length?'DUPLICATE_LOCAL_REPORT':'NO_MATCHED_LOCAL_REPORT');
 const r=candidates[0],kickoff=ts(e.startsAt),published=ts(r.publishedAt),reviewed=ts(r.reviewedAt);
 if(!id(e.eventId)||!id(e.home?.espnTeamId)||!id(e.away?.espnTeamId)||!textName(e.home?.name)||!textName(e.away?.name)||e.home.espnTeamId===e.away.espnTeamId||r.homeTeamId!==e.home.espnTeamId||r.awayTeamId!==e.away.espnTeamId||r.homeTeamName!==e.home.name||r.awayTeamName!==e.away.name||ts(r.startsAt)!==kickoff)return reportUnknown('LOCAL_REPORT_EVENT_IDENTITY_CONFLICT');
 if(!Object.hasOwn(allowed,r.sourceUrl)||!['PREGAME','GAME_DAY'].includes(r.stage))return reportUnknown('UNREVIEWED_SOURCE_OR_STAGE');
 if(!Number.isFinite(kickoff)||kickoff<=now||!Number.isFinite(published)||!Number.isFinite(reviewed)||published>reviewed||reviewed>now||now-published>=30*3600000)return reportUnknown('LOCAL_REPORT_STALE_OR_TIME_CONFLICT');
 const finalDeadline=kickoff-allowed[r.sourceUrl]*60000;
 if(r.stage==='PREGAME'&&now>=finalDeadline)return reportUnknown('GAME_DAY_UPDATE_REQUIRED');
 if(r.stage==='GAME_DAY'&&(dayET(published)!==dayET(kickoff)||kickoff-published>6*3600000))return reportUnknown('GAME_DAY_REPORT_TIME_CONFLICT');
 const designations=r.stage==='GAME_DAY'?['AVAILABLE','GAME_TIME_DECISION','OUT']:['AVAILABLE','PROBABLE','QUESTIONABLE','DOUBTFUL','OUT'];
 if(e.sport==='NCAAF'&&(r.sourceUrl.includes('bigten.org')||r.sourceUrl.includes('big12sports.com')))designations.push('OUT_FIRST_HALF');
 if(!Array.isArray(r.entries)||r.entries.length>200)return reportUnknown('INVALID_LOCAL_REPORT_ROWS');
 const entries=[],seen=new Set();
 for(const row of r.entries){
  if(!row||![r.homeTeamId,r.awayTeamId].includes(row.teamId)||!textName(row.name)||!designations.includes(row.designation))return reportUnknown('INVALID_LOCAL_REPORT_ROW');
  const k=row.teamId+'|'+row.name.toLowerCase();if(seen.has(k))return reportUnknown('DUPLICATE_LOCAL_REPORT_PLAYER');seen.add(k);
  entries.push({teamId:row.teamId,name:row.name,designation:row.designation,athleteId:null,status:'REVIEWED_NAME_ONLY_NOT_PLAYER_IDENTITY'});
 }
 return {...reportUnknown(null),status:entries.length?'LOCAL_REVIEWED_REPORT_EVIDENCE_ONLY':'LOCAL_REVIEWED_REPORT_EMPTY_NOT_CLEARANCE',sourceUrl:r.sourceUrl,stage:r.stage,publishedAt:new Date(published).toISOString(),reviewedAt:new Date(reviewed).toISOString(),entries};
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
  const personnel=personnelMatched?{status:p.status,reason:p.reason,injuries:p.injuries,lineupObservations:p.lineupObservations,rosterIdentities:p.rosterIdentities??[],issues:p.issues,source:p.source,fetchedAt:p.fetchedAt,expiresAt:p.expiresAt}:{status:'UNKNOWN',reason:['EVENT_SUMMARY_PERSONNEL_OBSERVED','EVENT_SUMMARY_NO_FRESH_PERSONNEL'].includes(p.status)?'PERSONNEL_EVENT_CONFLICT_OR_EXPIRED':p.reason??p.status,injuries:[],lineupObservations:[],rosterIdentities:[]};
  return {status:'GAME_DAY_SCENARIO_EVIDENCE_ONLY',...identity,weather,personnel,...(COLLEGE_REPORTS[e.sport]?{collegeAvailability:reviewedCollegeReport(env.PROP_LOCK_REVIEWED_COLLEGE_REPORTS_JSON,e,t)}:{}),...usage,...flags};
 }
 return {enabled,snapshot};
}

// Compare one explicitly selected retained player against already gathered event personnel.
// College canonical identities are ESPN IDs; other native IDs must never be equated by number/name.
const HISTORICAL_KEYS={NFL:/^id:00-\d{7}$/,MLB:/^mlb:[1-9]\d{0,11}$/,NHL:/^nhl:[1-9]\d{0,11}$/,NCAAB:/^ncaab:espn:[1-9]\d{0,11}$/,NCAAF:/^ncaaf:espn:[1-9]\d{0,11}$/};
const identityFlags={playerIdentityVerified:false,providerIdentityVerified:false,currentRosterVerified:false,upcomingAvailabilityVerified:false,lineupVerified:false,projection_enabled:false,calibrationVerified:false,automaticAdjustment:null,paidRequests:0,extraRequests:0};
const identityUnknown=reason=>({status:'IDENTITY_WITHHELD',reason,...identityFlags});
function validGameDayPlayer(sport,key){return Object.hasOwn(HISTORICAL_KEYS,sport)&&typeof key==='string'&&HISTORICAL_KEYS[sport].test(key);}
function reviewGameDayPlayer(session,c,selection,now,espnCrosswalk=null,nativeCandidates=null){
 const {sport,eventId,playerKey}=selection??{};
 if(!validGameDayPlayer(sport,playerKey)||!id(eventId))return identityUnknown('INVALID_PLAYER_IDENTITY_SELECTION');
 if(c?.status!=='GAME_DAY_SCENARIO_EVIDENCE_ONLY'||c.sport!==sport||c.eventId!==eventId||!fresh(c.scheduleFetchedAt,now)||!(ts(c.startsAt)>now)||!id(c.homeTeamId)||!id(c.awayTeamId)||c.homeTeamId===c.awayTeamId)return identityUnknown('FRESH_EVENT_IDENTITY_REQUIRED');
 const p=c.personnel;
 if(!['EVENT_SUMMARY_PERSONNEL_OBSERVED','EVENT_SUMMARY_NO_FRESH_PERSONNEL'].includes(p?.status)||p.source!=='ESPN_EVENT_SUMMARY'||!fresh(p.fetchedAt,now)||!(ts(p.expiresAt)>now))return identityUnknown('FRESH_EVENT_PERSONNEL_REQUIRED');
 let q;try{q=session.search({sport,query:playerKey,limit:2});}catch{return identityUnknown('HISTORICAL_SOURCE_UNAVAILABLE');}
 if(q?.status!=='HISTORICAL_PLAYER_SEARCH'||q.totalMatches!==1||!Array.isArray(q.players)||q.players.length!==1)return identityUnknown('EXACT_RETAINED_PLAYER_REQUIRED');
 const h=q.players[0];
 if(h.sport!==sport||h.playerKey!==playerKey||!textName(h.name)||!textName(h.latestObservedTeam))return identityUnknown('RETAINED_PLAYER_OR_TEAM_CONFLICT');
 if(Object.entries(p.issues??{}).some(([k,n])=>n>0&&/IDENTITY_UNRESOLVED|DUPLICATE|GROUP/.test(k)))return identityUnknown('EVENT_PERSONNEL_IDENTITY_INCOMPLETE');
 const roster=Array.isArray(p.rosterIdentities)?p.rosterIdentities:[],injuries=Array.isArray(p.injuries)?p.injuries:[],rows=[...roster,...injuries];
 if(rows.length>500||rows.some(r=>!id(r?.athleteId)||!textName(r?.name)||![c.homeTeamId,c.awayTeamId].includes(r.teamId)))return identityUnknown('INVALID_EVENT_PERSONNEL_IDENTITY');
 const college=['NCAAB','NCAAF'].includes(sport),direct=college;
 let athleteId=null,teamId=null,candidateUsed=false;
 if(direct){athleteId=playerKey.split(':').at(-1);teamId=h.latestObservedTeam;}
 else {
  const candidate=nativeCandidates?.status==='PINNED_NATIVE_ID_CANDIDATES_LOADED'?nativeCandidates.resolve(sport,playerKey):null;
  const hasCandidate=candidate?.status==='CANDIDATE_FOUND';
  if(espnCrosswalk?.status!=='OPERATOR_MAPPING_LOADED')return identityUnknown(hasCandidate?'REVIEWED_ESPN_TEAM_MAPPING_REQUIRED':'ESPN_NATIVE_ID_CROSSWALK_REQUIRED');
  const at=new Date(now).toISOString().slice(0,10);
  const candidates=[...new Set(rows.map(r=>r.athleteId))].filter(pid=>{const x=espnCrosswalk.resolve(sport,'player',pid,at);return x.status==='MAPPING_FOUND'&&x.canonicalId===playerKey;});
  const teams=[c.homeTeamId,c.awayTeamId].filter(tid=>{const x=espnCrosswalk.resolve(sport,'team',tid,at);return x.status==='MAPPING_FOUND'&&x.canonicalId===h.latestObservedTeam;});
  if(teams.length!==1)return identityUnknown(hasCandidate?'REVIEWED_ESPN_TEAM_MAPPING_REQUIRED':'EXACT_REVIEWED_ESPN_MAPPING_REQUIRED');
  [teamId]=teams;
  if(candidates.length>1)return identityUnknown('EXACT_REVIEWED_ESPN_MAPPING_REQUIRED');
  if(hasCandidate&&(candidate.canonicalId!==playerKey||!id(candidate.athleteId)||!textName(candidate.name)||candidate.name.toLowerCase()!==h.name.toLowerCase()))return identityUnknown('NATIVE_ID_CANDIDATE_HISTORICAL_NAME_CONFLICT');
  if(candidates.length===1){
   [athleteId]=candidates;
   if(hasCandidate&&candidate.athleteId!==athleteId)return identityUnknown('NATIVE_ID_CANDIDATE_REVIEWED_MAPPING_CONFLICT');
  } else if(hasCandidate){
   const existing=espnCrosswalk.resolve(sport,'player',candidate.athleteId,at);
   // A different provider ID for this canonical player may be absent from the
   // event rows; forward lookup alone cannot establish that no review exists.
   if(existing.status!=='MAPPING_MISSING'||espnCrosswalk.hasCanonical?.(sport,'player',playerKey)!==false)return identityUnknown('NATIVE_ID_CANDIDATE_REVIEWED_MAPPING_CONFLICT');
   athleteId=candidate.athleteId;candidateUsed=true;
  }else return identityUnknown('EXACT_REVIEWED_ESPN_MAPPING_REQUIRED');
 }
 if(!id(teamId)||![c.homeTeamId,c.awayTeamId].includes(teamId))return identityUnknown('RETAINED_TEAM_NOT_IN_EVENT');
 const expected=h.name.toLowerCase(),matched=rows.filter(r=>r.athleteId===athleteId);
 if(!matched.length)return identityUnknown('NO_EXACT_EVENT_PLAYER_OBSERVATION');
 if(matched.some(r=>r.teamId!==teamId||r.name.toLowerCase()!==expected)||rows.some(r=>r.athleteId!==athleteId&&r.teamId===teamId&&r.name.toLowerCase()===expected)||roster.filter(r=>r.athleteId===athleteId).length>1||injuries.filter(r=>r.athleteId===athleteId).length>1)return identityUnknown('EVENT_PLAYER_ID_TEAM_OR_NAME_CONFLICT');
 return {status:direct?'RETAINED_ESPN_ID_NAME_TEAM_CORROBORATED':candidateUsed?'PINNED_NATIVE_ID_CANDIDATE_CORROBORATED_UNVERIFIED':'REVIEWED_ESPN_CROSSWALK_CONSISTENT_UNVERIFIED',reason:null,sport,eventId,playerKey,athleteId,teamId,name:h.name,evidence:{rosterIdentityObserved:roster.some(r=>r.athleteId===athleteId),injuryReportObserved:injuries.some(r=>r.athleteId===athleteId)},...identityFlags};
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
module.exports={createScenarioContextSource,attachProviderScenario,reviewedCollegeReport,validGameDayPlayer,reviewGameDayPlayer};
