'use strict';
// An event-scoped ESPN summary is not a confirmed active roster or official lineup.
const {ROUTES}=require('./prop-lock-game-day-schedule.cjs');
const ROOT='https://site.api.espn.com/apis/site/v2/sports/',TTL=600000,MAX=4*1024*1024;
const flags={paidRequests:0,projection_enabled:false,automaticAdjustment:null,upcomingAvailabilityVerified:false,gameSpecificReportVerified:false,lineupVerified:false,currentRosterVerified:false};
const fail=(reason,extra={})=>({status:'UNAVAILABLE',reason,injuries:[],lineupObservations:[],rosterIdentities:[],requests:0,...flags,...extra});
const id=x=>typeof x==='string'&&/^[1-9]\d{0,11}$/.test(x);
const name=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f]/.test(x);
const time=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const fresh=(x,now,ttl)=>Number.isFinite(time(x))&&time(x)<=now&&now-time(x)<ttl;
const statuses=new Set(['OUT','DOUBTFUL','QUESTIONABLE','PROBABLE','DAY_TO_DAY','ACTIVE','AVAILABLE','INJURED_RESERVE','SUSPENSION','GTD','DTD']);
const designation=x=>typeof x==='string'?x.trim().toUpperCase().replace(/[ -]+/g,'_'):null;
function parseSummary(p,e,now){
 const h=p?.header,cs=h?.competitions,c=cs?.[0],teams=new Set([e.home.espnTeamId,e.away.espnTeamId]);
 if(h?.id!==e.eventId||!Array.isArray(cs)||cs.length!==1||c.id!==e.eventId||time(c.date)!==time(e.startsAt)||c.status?.type?.name!=='STATUS_SCHEDULED'||c.status?.type?.completed!==false||!Array.isArray(c.competitors)||c.competitors.length!==2)return fail('SUMMARY_EVENT_ID_TIME_OR_STATUS_CONFLICT');
 for(const [side,team] of [['home',e.home],['away',e.away]]){const x=c.competitors.filter(v=>v.homeAway===side);if(x.length!==1||x[0].team?.id!==team.espnTeamId||x[0].id!==undefined&&x[0].id!==team.espnTeamId)return fail('SUMMARY_TEAM_ID_CONFLICT');}
 const injuries=[],lineupObservations=[],rosterIdentities=[],issues={};const skip=k=>{issues[k]=(issues[k]??0)+1;};
 const groups=Array.isArray(p.injuries)?p.injuries:[],rosters=Array.isArray(p.rosters)?p.rosters:[];
 if(groups.length>2||rosters.length>2)return fail('SUMMARY_PERSONNEL_GROUP_LIMIT');
 const seen=new Set(),injuryGroups=new Set();
 for(const g of groups){
  const team=g.team?.id??g.id;if(!teams.has(team)||injuryGroups.has(team)||g.team?.id!==undefined&&g.id!==undefined&&g.team.id!==g.id||!Array.isArray(g.injuries)||g.injuries.length>100){skip('INJURY_GROUP_UNRESOLVED');continue;}injuryGroups.add(team);
  for(const a of g.injuries){
   const athlete=a?.athlete,pid=athlete?.id,n=athlete?.displayName??athlete?.fullName,status=designation(a?.status);
   if(!id(pid)||!name(n)||athlete?.team?.id!==undefined&&athlete.team.id!==team){skip('INJURY_ATHLETE_IDENTITY_UNRESOLVED');continue;}
   if(seen.has(pid)){skip('DUPLICATE_INJURY_ATHLETE');injuries.splice(0,injuries.length,...injuries.filter(x=>x.athleteId!==pid));continue;}seen.add(pid);
   if(!statuses.has(status)){skip('INJURY_STATUS_UNRECOGNIZED');continue;}
   if(!fresh(a.date,now,86400000)){skip('INJURY_REPORT_DATE_UNVERIFIED_OR_STALE');continue;}
   injuries.push({athleteId:pid,teamId:team,name:n,designation:status,reportDate:new Date(time(a.date)).toISOString(),status:'REPORTED_CONCERN_OR_STATUS_NOT_CLEARANCE'});
  }
 }
 const rosterGroups=new Set(),seenRoster=new Set();
 for(const g of rosters){
  const team=g.team?.id;if(!teams.has(team)||rosterGroups.has(team)||!Array.isArray(g.roster)||g.roster.length>150){skip('ROSTER_GROUP_UNRESOLVED');continue;}rosterGroups.add(team);
  for(const a of g.roster){
   const athlete=a?.athlete,pid=athlete?.id,n=athlete?.displayName??athlete?.fullName;
   if(!id(pid)||!name(n)||athlete?.team?.id!==undefined&&athlete.team.id!==team){skip('ROSTER_ATHLETE_IDENTITY_UNRESOLVED');continue;}
   if(seenRoster.has(pid)){skip('DUPLICATE_ROSTER_ATHLETE');lineupObservations.splice(0,lineupObservations.length,...lineupObservations.filter(x=>x.athleteId!==pid));rosterIdentities.splice(0,rosterIdentities.length,...rosterIdentities.filter(x=>x.athleteId!==pid));continue;}seenRoster.add(pid);
   rosterIdentities.push({athleteId:pid,teamId:team,name:n,status:'SUMMARY_ROSTER_IDENTITY_NOT_CONFIRMED_LINEUP'});
   if(a.starter!==true&&a.active!==true&&a.active!==false)continue;
   lineupObservations.push({athleteId:pid,teamId:team,name:n,reportedStarter:a.starter===true?true:null,reportedActive:typeof a.active==='boolean'?a.active:null,status:'SUMMARY_ROSTER_FLAG_NOT_CONFIRMED_LINEUP'});
  }
 }
 // Any group/identity conflict undermines that source, rather than treating absence as clearance.
 if(Object.keys(issues).some(k=>/GROUP|DUPLICATE/.test(k)))return fail('PERSONNEL_EVIDENCE_CONFLICT',{issues});
 return {status:injuries.length||lineupObservations.length||rosterIdentities.length?'EVENT_SUMMARY_PERSONNEL_OBSERVED':'EVENT_SUMMARY_NO_FRESH_PERSONNEL',reason:injuries.length||lineupObservations.length||rosterIdentities.length?null:!Array.isArray(p.injuries)&&!Array.isArray(p.rosters)?'PERSONNEL_FIELDS_ABSENT':'NO_FRESH_PERSONNEL_ROWS',source:'ESPN_EVENT_SUMMARY',injuries,lineupObservations,rosterIdentities,issues,injuryGroupsObserved:injuryGroups.size,rosterGroupsObserved:rosterGroups.size,injuryFieldPresent:Array.isArray(p.injuries),rosterFieldPresent:Array.isArray(p.rosters),...flags};
}
function createPersonnelSource({gameDaySource,env=process.env,fetcher=globalThis.fetch,clock=Date.now}={}){
 const enabled=()=>env.PROP_LOCK_PERSONNEL_ENABLED==='true';const cache=new Map(),attempts=[],busy=new Set();let blockedUntil=0;
 async function snapshot(input){
  if(!enabled())return fail('PERSONNEL_NOT_CONFIGURED');
  if(!input||Object.keys(input).length!==2||!Object.hasOwn(ROUTES,input.sport)||!id(input.eventId))return fail('INVALID_PERSONNEL_SELECTION');
  const s=await gameDaySource.snapshot({sport:input.sport}),now=clock(),e=s.events?.find(x=>x.eventId===input.eventId);
  const base={sport:input.sport,eventId:input.eventId,scheduleRequests:s.requests??0};
  if(!e||s.status!=='SCOREBOARD_OBSERVED'||!fresh(s.fetchedAt,now,TTL)||e.state!=='SCHEDULED'||!e.pregameScheduleObserved||time(e.startsAt)<=now)return fail('FRESH_PREGAME_EVENT_REQUIRED',base);
  const identity={...base,startsAt:e.startsAt,scheduleFetchedAt:s.fetchedAt,homeTeamId:e.home.espnTeamId,awayTeamId:e.away.espnTeamId};
  const k=input.sport+'|'+e.eventId,old=cache.get(k);
  function render(p,at,requests,cacheHit){const t=clock();if(t<at||t-at>=TTL||!fresh(s.fetchedAt,t,TTL)||time(e.startsAt)<=t)return fail('PERSONNEL_EVIDENCE_EXPIRED',{...identity,requests});return {...parseSummary(p,e,t),...identity,fetchedAt:new Date(at).toISOString(),expiresAt:new Date(at+TTL).toISOString(),requests,cacheHit};}
  if(old&&now>=old.at&&now-old.at<TTL)return render(old.payload,old.at,0,true);
  while(attempts.length&&now-attempts[0]>=TTL)attempts.shift();
  if(now<blockedUntil||attempts.length>=6||busy.has(k))return fail('PERSONNEL_LOCAL_BUDGET_OR_BUSY',identity);
  attempts.push(now);busy.add(k);
  try{
   const r=await fetcher(ROOT+ROUTES[input.sport]+'/summary?event='+e.eventId,{headers:{Accept:'application/json'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
   if(r.status===403||r.status===429){blockedUntil=now+TTL;return fail('PERSONNEL_RATE_LIMIT_OR_ACCESS',{...identity,requests:1});}
   if(!r.ok||!r.body)return fail('PERSONNEL_REQUEST_FAILED',{...identity,requests:1});
   const reader=r.body.getReader(),chunks=[];let size=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>MAX){await reader.cancel();return fail('PERSONNEL_RESPONSE_LIMIT',{...identity,requests:1});}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const p=JSON.parse(Buffer.concat(chunks).toString('utf8')),at=clock(),result=render(p,at,1,false);
   if(['EVENT_SUMMARY_PERSONNEL_OBSERVED','EVENT_SUMMARY_NO_FRESH_PERSONNEL'].includes(result.status)){if(cache.size>=200)cache.delete(cache.keys().next().value);cache.set(k,{at,payload:p});}return result;
  }catch{return fail('PERSONNEL_REQUEST_FAILED',{...identity,requests:1});}finally{busy.delete(k);}
 }
 return {enabled,snapshot};
}
module.exports={createPersonnelSource,parseSummary};
