'use strict';
// Optional independent schedule comparison. No sportsbook calls or player roster claims.
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const ROOT='https://site.api.espn.com/apis/site/v2/sports/';
const ROUTES={NBA:'basketball/nba',NFL:'football/nfl',MLB:'baseball/mlb',NHL:'hockey/nhl',NCAAB:'basketball/mens-college-basketball',NCAAF:'football/college-football'};
const code=x=>typeof x==='string'&&/^[A-Z0-9-]{1,8}$/.test(x);
const id=x=>typeof x==='string'&&/^\d{1,10}$/.test(x);
const espnTime=x=>timestamp(typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(x)?x.replace(/Z$/,':00Z'):x);
const fail=reason=>({status:'UNAVAILABLE',reason,upcomingMatchupVerified:false});
const name=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x)?x.toLowerCase():null;
function dateET(t){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(t)).map(x=>[x.type,x.value]));return p.year+p.month+p.day;}
function eventSelection(m,now){
 const start=timestamp(m?.startsAt);if(!Object.hasOwn(ROUTES,m?.sport)||start===null||start<=now||!name(m.providerHomeName)||!name(m.providerAwayName)||name(m.providerHomeName)===name(m.providerAwayName)||!name(m.providerHomeId)||!name(m.providerAwayId)||m.providerHomeId===m.providerAwayId)return null;
 return {start,day:dateET(start),home:name(m.providerHomeName),away:name(m.providerAwayName)};
}
function compareSchedule(payload,m,now){
 const x=eventSelection(m,now);if(!x)return fail('INVALID_UPCOMING_PROVIDER_EVENT');
 if(!Array.isArray(payload?.events)||payload.events.length>100)return fail('INVALID_SCHEDULE_RESPONSE');
 const matches=[],ids=new Set();
 for(const e of payload.events){
  const c=e?.competitions;if(!Array.isArray(c)||c.length!==1||!Array.isArray(c[0].competitors)||c[0].competitors.length!==2||!/^\d+$/.test(e.id??'')||ids.has(e.id))return fail('INVALID_SCHEDULE_EVENT');ids.add(e.id);
  const home=c[0].competitors.filter(t=>t.homeAway==='home'),away=c[0].competitors.filter(t=>t.homeAway==='away');
  const h=home[0]?.team,a=away[0]?.team,start=espnTime(e.date),state=e.status?.type;
  if(home.length!==1||away.length!==1||start===null||!name(h?.displayName)||!name(a?.displayName)||!code(h?.abbreviation)||!code(a?.abbreviation)||h.abbreviation===a.abbreviation||!state||typeof state.completed!=='boolean')return fail('INVALID_SCHEDULE_EVENT');
  if(name(h.displayName)===x.home&&name(a.displayName)===x.away&&start===x.start)matches.push({id:e.id,start,home:h.abbreviation,away:a.abbreviation,homeId:id(h.id)?h.id:null,awayId:id(a.id)?a.id:null,state});
 }
 if(matches.length!==1)return fail(matches.length?'AMBIGUOUS_SCHEDULE_MATCH':'EXACT_SCHEDULE_MATCH_NOT_FOUND');
 const g=matches[0];if(g.state.state!=='pre'||g.state.completed||g.state.name!=='STATUS_SCHEDULED'||g.start<=now)return fail('INDEPENDENT_GAME_NOT_UPCOMING');
 return {status:'INDEPENDENT_SCHEDULE_MATCH',source:'ESPN',sport:m.sport,eventId:g.id,espnHomeCode:g.home,espnAwayCode:g.away,espnHomeId:g.homeId,espnAwayId:g.awayId,startsAt:new Date(g.start).toISOString(),upcomingMatchupVerified:false};
}
function createScheduleSource({fetcher=globalThis.fetch,env=process.env,clock=Date.now}={}){
 let cached=null,busy=false,lastAttempt=-Infinity;
 async function match(m){
  if(env.PROP_LOCK_SCHEDULE_ENABLED!=='true')return fail('SCHEDULE_NOT_CONFIGURED');
  const now=clock(),x=eventSelection(m,now);if(!x)return fail('INVALID_UPCOMING_PROVIDER_EVENT');
  if(cached?.sport===m.sport&&cached.day===x.day&&now>=cached.at&&now-cached.at<600000)return {...compareSchedule(cached.payload,m,now),fetchedAt:new Date(cached.at).toISOString(),requests:0,cacheHit:true};
  if(busy||now-lastAttempt<60000)return fail('SCHEDULE_LOCAL_COOLDOWN');busy=true;lastAttempt=now;
  try{
   const r=await fetcher(ROOT+ROUTES[m.sport]+'/scoreboard?dates='+x.day+'&limit=100',{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
   if(!r.ok||!r.body)return {...fail('SCHEDULE_REQUEST_FAILED'),requests:1};
   const reader=r.body.getReader();let chunks=[],size=0;try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();return {...fail('SCHEDULE_RESPONSE_LIMIT'),requests:1};}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const payload=JSON.parse(Buffer.concat(chunks).toString('utf8')),at=clock();const result=compareSchedule(payload,m,at);
   if(result.status==='INDEPENDENT_SCHEDULE_MATCH')cached={sport:m.sport,day:x.day,at,payload};
   return {...result,fetchedAt:new Date(at).toISOString(),requests:1,cacheHit:false};
  }catch{return {...fail('SCHEDULE_REQUEST_FAILED'),requests:1};}finally{busy=false;}
 }
 return {match,enabled:()=>env.PROP_LOCK_SCHEDULE_ENABLED==='true'};
}
async function attachScheduleReview(snapshot,source){
 if(!source.enabled()||snapshot?.status!=='PROVIDER_SNAPSHOT_UNVERIFIED'||!snapshot.markets?.length||!Object.hasOwn(ROUTES,snapshot.markets[0].sport))return snapshot;
 const first=snapshot.markets[0],fields=['sport','eventId','startsAt','providerHomeId','providerAwayId','providerHomeName','providerAwayName'];
 const review=snapshot.markets.every(m=>fields.every(k=>m[k]===first[k])&&[m.providerHomeId,m.providerAwayId].includes(m.providerTeamId)&&[m.providerHomeId,m.providerAwayId].includes(m.providerOpponentId)&&m.providerTeamId!==m.providerOpponentId)?await source.match(first):fail('PROVIDER_EVENT_CONFLICT');
 return {...snapshot,scheduleReview:review,upcomingMatchupVerified:false};
}
module.exports={createScheduleSource,compareSchedule,attachScheduleReview};
