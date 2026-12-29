'use strict';
// Public scoreboard observations, separate from market and historical identities.
const ROOT='https://site.api.espn.com/apis/site/v2/sports/';
const ROUTES={NFL:'football/nfl',NBA:'basketball/nba',MLB:'baseball/mlb',NHL:'hockey/nhl',NCAAB:'basketball/mens-college-basketball',NCAAF:'football/college-football'};
const GROUP={NCAAB:'50',NCAAF:'80'};
const MAX_EVENTS=200,MAX_BYTES=4*1024*1024,TTL=600000,COOLDOWN=60000;
const flags={marketLineVerified:false,currentRosterVerified:false,upcomingMatchupVerified:false,contextVerified:false,projection_enabled:false,calibrationVerified:false,paidRequests:0,coverageComplete:false};
const fail=(reason,extra={})=>({status:'UNAVAILABLE',reason,events:[],...flags,...extra});
const id=v=>typeof v==='string'&&/^[1-9]\d{0,11}$/.test(v);
const str=(v,n=160)=>typeof v==='string'&&v.length>0&&v.length<=n&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
const iso=v=>{if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{3})?)?Z$/.test(v))return null;const expanded=v.length===17?v.slice(0,-1)+':00Z':v;const t=Date.parse(expanded);return Number.isFinite(t)&&new Date(t).toISOString()===expanded.replace(/Z$/,expanded.includes('.')?'Z':'.000Z')?new Date(t).toISOString():null;};
function dayET(ms){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(ms)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;}
function team(t){
 if(!id(t?.id)||!str(t.displayName))return null;
 // Abbreviations are presentation metadata, not canonical source identity.
 return {espnTeamId:t.id,code:str(t.abbreviation,24)?t.abbreviation:null,name:t.displayName};
}
function gameState(t){
 if(!t||typeof t.completed!=='boolean'||typeof t.name!=='string')return null;
 if(['STATUS_POSTPONED','STATUS_CANCELED','STATUS_CANCELLED','STATUS_SUSPENDED','STATUS_DELAYED'].includes(t.name)&&!t.completed)return t.name.replace('STATUS_','');
 if(t.state==='pre'&&!t.completed&&t.name==='STATUS_SCHEDULED')return 'SCHEDULED';
 if(t.state==='in'&&!t.completed)return 'IN_PROGRESS';
 if(t.state==='post'&&t.completed&&/^STATUS_FINAL(?:_|$)/.test(t.name))return 'FINAL';
 return 'STATUS_UNCONFIRMED';
}
function normalize(payload,sport,day){
 if(!Object.hasOwn(ROUTES,sport)||!/^\d{4}-\d\d-\d\d$/.test(day)||!Array.isArray(payload?.leagues)||payload.leagues.length!==1||payload.leagues[0]?.slug!==ROUTES[sport].split('/')[1]||!Array.isArray(payload.events)||payload.events.length>MAX_EVENTS)return fail('INVALID_SCOREBOARD_SCOPE');
 const ids=new Set(),events=[],withheld={},withheldExamples=[];const skip=(k,eventId)=>{withheld[k]=(withheld[k]??0)+1;if(withheldExamples.length<12)withheldExamples.push({eventId,reason:k});};
 for(const e of payload.events){
  if(!id(e?.id)||ids.has(e.id))return fail('DUPLICATE_OR_INVALID_EVENT_ID');ids.add(e.id);
  const c=e.competitions;
  if(!Array.isArray(c)||c.length!==1||c[0]?.id!==e.id||!Array.isArray(c[0].competitors)||c[0].competitors.length!==2){skip('COMPETITION_IDENTITY',e.id);continue;}
  const g=c[0],home=g.competitors.filter(x=>x.homeAway==='home'),away=g.competitors.filter(x=>x.homeAway==='away');
  const h=team(home[0]?.team),a=team(away[0]?.team),start=iso(e.date),state=gameState(e.status?.type);
  if(home.length!==1||away.length!==1){skip('HOME_AWAY_IDENTITY',e.id);continue;}
  if(!h||!a){const invalid=[home[0]?.team,away[0]?.team].find(t=>!id(t?.id)||!str(t.displayName));skip(!id(invalid?.id)?'MISSING_OR_INVALID_TEAM_ID':'INVALID_TEAM_NAME',e.id);continue;}
  if(h.espnTeamId===a.espnTeamId){skip('DUPLICATE_TEAM_ID',e.id);continue;}
  if([...home,...away].some(x=>x.id!==undefined&&x.id!==x.team.id)){skip('COMPETITOR_TEAM_ID_CONFLICT',e.id);continue;}
  if(!start||iso(g.date)!==start){skip('GAME_TIME_CONFLICT',e.id);continue;}
  if(!state){skip('INVALID_GAME_STATE',e.id);continue;}
  if(dayET(Date.parse(start))!==day){skip('OUTSIDE_EASTERN_DATE',e.id);continue;}
  if(g.status?.type&&(gameState(g.status.type)!==state||g.status.type.name!==e.status.type.name)){skip('STATUS_CONFLICT',e.id);continue;}
  const v=g.venue,venue=v&&id(v.id)&&str(v.fullName)?{espnVenueId:v.id,name:v.fullName,city:str(v.address?.city,100)?v.address.city:null,region:str(v.address?.state,100)?v.address.state:null,indoor:typeof v.indoor==='boolean'?v.indoor:null}:null;
  events.push({sport,eventId:e.id,identityNamespace:'ESPN',startsAt:start,home:h,away:a,state,sourceStatus:e.status.type.name,neutralSite:typeof g.neutralSite==='boolean'?g.neutralSite:null,venue});
 }
 events.sort((a,b)=>a.startsAt.localeCompare(b.startsAt)||a.eventId.localeCompare(b.eventId));
 const skipped=Object.values(withheld).reduce((a,b)=>a+b,0);
 return {status:events.length?'SCOREBOARD_OBSERVED':payload.events.length?'NO_VALID_EVENTS':'NO_EVENTS_REPORTED',source:'ESPN_PUBLIC_SCOREBOARD',sport,date:day,scope:GROUP[sport]?'ESPN_GROUP_'+GROUP[sport]:'LEAGUE_SCOREBOARD',events,received:payload.events.length,withheld:skipped,withheldReasons:withheld,withheldExamples,atEventLimit:payload.events.length===MAX_EVENTS,...flags};
}
function createGameDaySource({fetcher=globalThis.fetch,env=process.env,clock=Date.now}={}){
 const cache=new Map(),attempts=[],last=new Map(),busy=new Set();let blockedUntil=-Infinity;
 const enabled=()=>env.PROP_LOCK_GAME_DAY_ENABLED==='true';
 function render(snapshot,at,now,requests,cacheHit){
  if(now<at||now-at>=TTL)return fail('SCOREBOARD_OBSERVATION_EXPIRED',{requests});
  const events=snapshot.events.map(e=>({...e,state:e.state==='SCHEDULED'&&Date.parse(e.startsAt)<=now?'START_PASSED_UNCONFIRMED':e.state,pregameScheduleObserved:e.state==='SCHEDULED'&&Date.parse(e.startsAt)>now}));
  return {...snapshot,events,fetchedAt:new Date(at).toISOString(),expiresAt:new Date(at+TTL).toISOString(),requests,cacheHit};
 }
 async function snapshot(input){
  if(!enabled())return fail('GAME_DAY_NOT_CONFIGURED',{requests:0});
  if(!input||Object.keys(input).length!==1||!Object.hasOwn(ROUTES,input.sport))return fail('INVALID_GAME_DAY_SELECTION',{requests:0});
  const sport=input.sport,now=clock(),day=dayET(now),k=sport+'|'+day,old=cache.get(sport);
  if(old?.day===day&&now>=old.at&&now-old.at<TTL)return render(old.snapshot,old.at,now,0,true);
  while(attempts.length&&now-attempts[0]>=TTL)attempts.shift();
  if(now<blockedUntil||attempts.length>=6||busy.has(sport)||now-(last.get(sport)??-Infinity)<COOLDOWN)return fail('GAME_DAY_LOCAL_BUDGET_OR_COOLDOWN',{requests:0});
  attempts.push(now);last.set(sport,now);busy.add(sport);
  try{
   const url=ROOT+ROUTES[sport]+'/scoreboard?dates='+day.replace(/-/g,'')+'&limit='+MAX_EVENTS+(GROUP[sport]?'&groups='+GROUP[sport]:'');
   const r=await fetcher(url,{headers:{Accept:'application/json'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(15000)});
   if(r.status===403||r.status===429){blockedUntil=now+TTL;return fail('SCOREBOARD_RATE_LIMIT_OR_ACCESS',{requests:1});}
   if(!r.ok||!r.body)return fail('SCOREBOARD_REQUEST_FAILED',{requests:1});
   const reader=r.body.getReader(),chunks=[];let size=0;
   try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>MAX_BYTES){await reader.cancel();return fail('SCOREBOARD_RESPONSE_LIMIT',{requests:1});}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const at=clock();if(at<now||dayET(at)!==day)return fail('SCOREBOARD_DATE_CHANGED_DURING_REQUEST',{requests:1});
   const result=normalize(JSON.parse(Buffer.concat(chunks).toString('utf8')),sport,day);
   if(result.status==='UNAVAILABLE')return {...result,requests:1};
   cache.set(sport,{day,at,snapshot:result});return render(result,at,at,1,false);
  }catch{return fail('SCOREBOARD_REQUEST_FAILED',{requests:1});}finally{busy.delete(sport);}
 }
 return {enabled,snapshot};
}
module.exports={createGameDaySource,normalize,dayET,ROUTES};
