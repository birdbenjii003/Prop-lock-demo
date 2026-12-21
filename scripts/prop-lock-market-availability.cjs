'use strict';
// League injury reports are context, not game-specific availability clearance.
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const INJURY_URL='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries';
const id=x=>typeof x==='string'&&/^\d{1,10}$/.test(x);
const name=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f]/.test(x)?x.toLowerCase():null;
const date=x=>timestamp(typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(x)?x.replace(/Z$/,':00Z'):x);
const flags={upcomingAvailabilityVerified:false,gameSpecificReportVerified:false,automaticAdjustment:null};
const fail=reason=>({status:'UNAVAILABLE',reason,...flags});
const known=new Map([['out','OUT'],['doubtful','DOUBTFUL'],['questionable','QUESTIONABLE'],['probable','PROBABLE'],['day-to-day','DAY_TO_DAY'],['available','AVAILABLE'],['active','ACTIVE'],['injured reserve','INJURED_RESERVE'],['suspension','SUSPENSION']]);
function athleteIdentity(a){
 const ids=new Set();if(a?.id!==undefined){if(!id(a.id))return null;ids.add(a.id);}
 if(Array.isArray(a?.links))for(const link of a.links){
  if(typeof link?.href!=='string')continue;
  try{const u=new URL(link.href);if(u.protocol!=='https:'||!['www.espn.com','espn.com'].includes(u.hostname)||u.username||u.password||u.port)continue;const match=/^\/nba\/player\/(?:[a-z-]+\/)?_\/id\/([1-9]\d{0,9})(?:\/[a-zA-Z0-9%_-]+)?\/?$/.exec(u.pathname);if(match)ids.add(match[1]);}catch{}
 }
 return ids.size===1?[...ids][0]:null;
}
function parseInjuries(payload){
 if(!Array.isArray(payload?.injuries)||payload.injuries.length>40)return fail('INJURY_SCHEMA_UNRECOGNIZED');
 const teams=new Map(),byId=new Map(),unresolvedNames=new Map();let entries=0,missingIdentity=0;
 for(const group of payload.injuries){
  // Live ESPN schema has direct group.id; nested team.id is also supported only if consistent.
  const direct=group?.id,nested=group?.team?.id,team=direct??nested;
  if(direct!==undefined&&nested!==undefined&&direct!==nested)return fail('INJURY_TEAM_SCHEMA_CONFLICT');
  if(!id(team)||teams.has(team)||!Array.isArray(group.injuries)||group.injuries.length>50)return fail('INJURY_TEAM_SCHEMA_CONFLICT');
  teams.set(team,true);
  for(const e of group.injuries){
   entries++;const athlete=e?.athlete,pid=athleteIdentity(athlete),n=name(athlete?.displayName??athlete?.fullName),status=typeof e?.status==='string'?known.get(e.status.trim().toLowerCase()):null;
   if(!id(pid)||!n||athlete?.team?.id!==undefined&&athlete.team.id!==team){missingIdentity++;if(n){const names=unresolvedNames.get(team)??new Set();names.add(n);unresolvedNames.set(team,names);}else teams.set(team,false);continue;}
   const rows=byId.get(pid)??[];rows.push({team,name:n,status:status??null,sourceDate:date(e.date)});byId.set(pid,rows);
  }
 }
 return {status:'INJURY_SCHEMA_OBSERVED',teams,byId,unresolvedNames,entries,missingIdentity};
}
function reviewAvailability(snapshot,report,now){
 if(report.status!=='INJURY_SCHEMA_OBSERVED')return {...snapshot,availabilityReview:report};
 const s=snapshot.scheduleReview;
 const markets=snapshot.markets.map(m=>{
  const result=(status,reason,extra={})=>({...m,availabilityEvidence:{status,reason,source:'ESPN',...extra,...flags}});
  const pid=/^nba:(\d{1,10})$/.exec(m.historicalIdentity?.playerKey??'')?.[1];
  if(m.rosterEvidence?.status!=='ROSTER_ID_AND_NAME_CORROBORATED'||!pid)return result('UNAVAILABLE','ROSTER_IDENTITY_REQUIRED');
  const team=m.providerTeamId===m.providerHomeId?s.espnHomeId:m.providerTeamId===m.providerAwayId?s.espnAwayId:null;
  if(!id(team))return result('UNAVAILABLE','TEAM_ID_REQUIRED');
  const rows=report.byId.get(pid)??[];
  if(report.unresolvedNames?.get(team)?.has(name(m.playerName)))return result('UNAVAILABLE','INJURY_IDENTITY_UNRESOLVED');
  if(!rows.length)return result('UNKNOWN','NO_MATCHED_INJURY_ENTRY_NOT_CLEARANCE');
  if(rows.length!==1||rows[0].team!==team||rows[0].name!==name(m.playerName)||report.teams.get(team)!==true)return result('UNAVAILABLE','INJURY_ID_TEAM_OR_NAME_CONFLICT');
  const row=rows[0];if(!row.status)return result('UNAVAILABLE','INJURY_STATUS_UNRECOGNIZED');
  if(row.sourceDate===null||row.sourceDate>now)return result('UNKNOWN','INJURY_DATE_UNVERIFIED',{designation:row.status});
  const sourceDate=new Date(row.sourceDate).toISOString();
  if(now-row.sourceDate>86400000)return result('STALE_REPORT_REVIEW','INJURY_DATE_OLDER_THAN_24H',{designation:row.status,sourceDate});
  return result(['OUT','DOUBTFUL','QUESTIONABLE','DAY_TO_DAY','INJURED_RESERVE','SUSPENSION'].includes(row.status)?'REPORTED_CONCERN_REVIEW_ONLY':'REPORTED_STATUS_NOT_CLEARANCE',null,{designation:row.status,sourceDate});
 });
 const count=status=>markets.filter(m=>m.availabilityEvidence.status===status).length;
 return {...snapshot,markets,availabilityReview:{status:'INJURY_CONTEXT_REVIEWED',reviewed:markets.length,reportedConcerns:count('REPORTED_CONCERN_REVIEW_ONLY'),reportedOther:count('REPORTED_STATUS_NOT_CLEARANCE'),stale:count('STALE_REPORT_REVIEW'),unknown:count('UNKNOWN'),unavailable:count('UNAVAILABLE'),...flags}};
}
function createAvailabilitySource({env=process.env,fetcher=globalThis.fetch,clock=Date.now}={}){
 let cached=null,busy=false,lastAttempt=-Infinity;
 async function check(snapshot){
  if(env.PROP_LOCK_AVAILABILITY_ENABLED!=='true'||snapshot?.markets?.[0]?.sport!=='NBA')return snapshot;
  const now=clock(),s=snapshot.scheduleReview,fetched=timestamp(s?.fetchedAt),start=timestamp(s?.startsAt);
  if(s?.status!=='INDEPENDENT_SCHEDULE_MATCH'||s.source!=='ESPN'||s.sport!=='NBA'||fetched===null||fetched>now||now-fetched>=600000||start===null||start<=now||snapshot.rosterReview?.status!=='ROSTER_COMPARISON_COMPLETE'||!snapshot.rosterReview.corroborated)return {...snapshot,availabilityReview:fail('FRESH_SCHEDULE_AND_CORROBORATED_ROSTER_REQUIRED')};
  if(cached&&now>=cached.at&&now-cached.at<600000)return {...reviewAvailability(snapshot,cached.report,now),availabilityRequests:0};
  if(busy||now-lastAttempt<60000)return {...snapshot,availabilityReview:fail('INJURY_LOCAL_COOLDOWN')};busy=true;lastAttempt=now;
  try{
   const r=await fetcher(INJURY_URL,{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!r.ok||!r.body)return {...snapshot,availabilityReview:fail('INJURY_REQUEST_FAILED'),availabilityRequests:1};
   const reader=r.body.getReader();let size=0,chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();return {...snapshot,availabilityReview:fail('INJURY_RESPONSE_LIMIT'),availabilityRequests:1};}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const report=parseInjuries(JSON.parse(Buffer.concat(chunks).toString('utf8'))),at=clock();if(report.status!=='INJURY_SCHEMA_OBSERVED')return {...snapshot,availabilityReview:report,availabilityRequests:1};
   cached={at,report};if(at>=start||at-fetched>=600000)return {...snapshot,availabilityReview:fail('SCHEDULE_EXPIRED_DURING_INJURY_CHECK'),availabilityRequests:1};
   return {...reviewAvailability(snapshot,report,at),availabilityRequests:1};
  }catch{return {...snapshot,availabilityReview:fail('INJURY_REQUEST_FAILED'),availabilityRequests:1};}finally{busy=false;}
 }
 return {check};
}
module.exports={parseInjuries,reviewAvailability,createAvailabilitySource};
