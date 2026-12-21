'use strict';
// Private, opt-in, two-request maximum per cache miss, no retry or pagination.
const {SPORTS}=require('./research-evidence-gateway.cjs');
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const BASE='https://api.sportsgameodds.com/v2/';
const BOOKS=['draftkings','fanduel'],MAX_ROWS=20,CACHE_TTL_MS=600000,MONTHLY_CAP=2500,MONTHLY_RESERVE=250;
const football={passing_yards:['Passing Yards'],rushing_yards:['Rushing Yards'],receiving_yards:['Receiving Yards']};
const basketball={points:['Points'],rebounds:['Rebounds'],assists:['Assists'],blocks:['Blocks'],steals:['Steals'],turnovers:['Turnovers'],threePointersMade:['Three Pointers Made'],'points+rebounds+assists':['Points + Rebounds + Assists'],'points+rebounds':['Points + Rebounds'],'points+assists':['Points + Assists'],'rebounds+assists':['Rebounds + Assists']};
const MAP={NFL:football,NCAAF:football,NBA:basketball,NCAAB:basketball,MLB:{batting_hits:['hits','BATTER'],batting_homeRuns:['homeRuns','BATTER'],batting_RBI:['rbi','BATTER'],batting_stolenBases:['stolenBases','BATTER'],pitching_strikeouts:['strikeouts','PITCHER'],pitching_outs:['outs','PITCHER'],pitching_hits:['hitsAllowed','PITCHER'],pitching_earnedRuns:['earnedRuns','PITCHER']},NHL:{points:['goals','SKATER'],assists:['assists','SKATER'],shots_onGoal:['shots','SKATER'],blocks:['blockedShots','SKATER'],goalie_saves:['saves','GOALIE']}};
const flags={marketLineVerified:false,identityMappingVerified:false,upcomingMatchupVerified:false,projection_enabled:false,calibrationVerified:false};
const fail=reason=>({status:'UNAVAILABLE',reason,markets:[],...flags});
const word=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const integer=x=>Number.isSafeInteger(x)&&x>=0?x:typeof x==='string'&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))?Number(x):null;
function quotaSnapshot(p){
 const d=p?.data;if(p?.success!==true||d?.isActive!==true||d.tier!=='amateur')return {reason:'FREE_TIER_NOT_CONFIRMED'};
 const m=d.rateLimits?.['per-month'],minute=d.rateLimits?.['per-minute'];
 const max=integer(m?.['max-entities']??m?.maxEntitiesPerInterval),used=integer(m?.['current-entities']??m?.currentIntervalEntities);
 const rm=integer(minute?.['max-requests']??minute?.maxRequestsPerInterval),ru=integer(minute?.['current-requests']??minute?.currentIntervalRequests);
 if([max,used,rm,ru].some(x=>x===null)||max<1||rm<1)return {reason:'QUOTA_NOT_CONFIRMED'};
 const limit=Math.min(max,MONTHLY_CAP), remaining=Math.max(0,limit-used), reserve=Math.min(MONTHLY_RESERVE,Math.ceil(limit/10));
 const quota={monthlyLimit:limit,monthlyUsedAtCheck:used,monthlyRemainingAtCheck:remaining,monthlyReserve:reserve,requestsRemainingAtCheck:Math.max(0,Math.min(rm,10)-ru)};
 return {reason:remaining<=reserve||quota.requestsRemainingAtCheck<1?'QUOTA_RESERVE_REQUIRED':null,quota};
}
function usageGate(p){
 return quotaSnapshot(p).reason;
}
function extract(p,sport,now,bookmaker=null){
 if(p?.success!==true||!Array.isArray(p.data)||p.data.length>1)return fail('INVALID_BOUNDED_RESPONSE');
 const candidates=[],seen=new Set(),diagnostics={events:p.data.length,paired:0,withheld:0};
 for(const e of p.data){
  const start=timestamp(e?.status?.startsAt),home=e?.teams?.home,away=e?.teams?.away;
  if(e?.leagueID!==sport||!word(e.eventID)||start===null||start<=now||e.status.started!==false||e.status.cancelled===true||e.status.ended===true||e.status.finalized===true||e.status.live===true||!word(home?.teamID)||!word(away?.teamID)||home.teamID===away.teamID||!obj(e.players)||!obj(e.odds))return fail('INVALID_PREGAME_EVENT');
  const groups=new Map();
  for(const o of Object.values(e.odds)){
   if(!obj(o)||!Object.hasOwn(MAP[sport],o.statID)||o.periodID!=='game'||o.betTypeID!=='ou'||!['over','under'].includes(o.sideID)||o.started===true||o.ended===true)continue;
   const pid=o.playerID??o.statEntityID;
   if(!word(pid)||o.statEntityID!==undefined&&o.statEntityID!==pid||!Object.hasOwn(e.players,pid))continue;
   const player=e.players[pid];
   if(player.playerID!==pid||!word(player.name)||![home.teamID,away.teamID].includes(player.teamID)){diagnostics.withheld++;continue;}
   const opposite=player.teamID===home.teamID?away:home;
   for(const book of bookmaker?[bookmaker]:BOOKS){
    const q=o.byBookmaker?.[book];if(!q||q.available!==true)continue;
    const line=typeof q.overUnder==='number'?q.overUnder:typeof q.overUnder==='string'&&/^\d+(?:\.\d+)?$/.test(q.overUnder)?Number(q.overUnder):NaN;
    const updated=timestamp(q.lastUpdatedAt);
    if(!Number.isFinite(line)||line<0||line>1000||updated===null||updated>now||now-updated>900000||updated>=start){diagnostics.withheld++;continue;}
    const key=JSON.stringify([e.eventID,pid,o.statID,book,line]),group=groups.get(key)??[];
    group.push({side:o.sideID,updated,player,opposite,book,line,statID:o.statID});groups.set(key,group);
   }
  }
  for(const [key,g] of groups){
   if(g.length!==2||new Set(g.map(x=>x.side)).size!==2||seen.has(key)){diagnostics.withheld+=g.length;continue;}seen.add(key);
   const x=g[0],[stat,role=null]=MAP[sport][x.statID];diagnostics.paired++;
   candidates.push({sport,eventId:e.eventID,providerPlayerId:x.player.playerID,playerName:x.player.name,providerTeamId:x.player.teamID,providerOpponentId:x.opposite.teamID,opponentName:word(x.opposite.names?.long)?x.opposite.names.long:x.opposite.teamID,providerHomeId:home.teamID,providerAwayId:away.teamID,providerHomeName:word(home.names?.long)?home.names.long:null,providerAwayName:word(away.names?.long)?away.names.long:null,stat,role,line:x.line,bookmaker:x.book,startsAt:e.status.startsAt,observedAt:new Date(Math.min(...g.map(y=>y.updated))).toISOString(),...flags});
  }
 }
 candidates.sort((a,b)=>a.playerName.localeCompare(b.playerName)||a.stat.localeCompare(b.stat)||a.bookmaker.localeCompare(b.bookmaker)||a.line-b.line);
 return {status:candidates.length?'PROVIDER_SNAPSHOT_UNVERIFIED':'NO_ELIGIBLE_MARKETS',source:'SportsGameOdds',capturedAt:new Date(now).toISOString(),markets:candidates.slice(0,MAX_ROWS),diagnostics:{...diagnostics,displayed:Math.min(MAX_ROWS,candidates.length),remainingWithheld:Math.max(0,candidates.length-MAX_ROWS),paginationFollowed:false},...flags};
}
async function jsonRequest(fetcher,token,path,maxBytes){
 const response=await fetcher(BASE+path,{headers:{'X-Api-Key':token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(18000)});
 if(!response.ok)throw Error(response.status===429?'PROVIDER_RATE_LIMITED':response.status===401||response.status===403?'PROVIDER_ACCESS_DENIED':'PROVIDER_REQUEST_FAILED');
 const reader=response.body?.getReader();if(!reader)throw Error('INVALID_PROVIDER_BODY');
 const chunks=[];let bytes=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>maxBytes){await reader.cancel();throw Error('PROVIDER_RESPONSE_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('INVALID_PROVIDER_JSON');}
}
function createMarketSource({fetcher=globalThis.fetch,env=process.env,clock=Date.now}={}){
 let busy=false,lastAttempt=-Infinity;
 const cache=new Map();
 const enabled=()=>env.PROP_LOCK_MARKET_ENABLED==='true'&&word(env.SPORTSGAMEODDS_API_KEY);
 const valid=input=>obj(input)&&Object.keys(input).every(k=>['sport','bookmaker'].includes(k))&&SPORTS.includes(input.sport)&&BOOKS.includes(input.bookmaker);
 function cachedSnapshot(input){
  if(!valid(input))return {...fail('INVALID_PROVIDER_SELECTION'),requests:0};
  if(!enabled())return {...fail('PROVIDER_NOT_CONFIGURED'),requests:0};
  const now=clock(),cached=cache.get(input.sport);
  if(cached&&now>=cached.at&&now-cached.at<CACHE_TTL_MS){
   const result=extract(cached.data,input.sport,now,input.bookmaker);
   if(result.status!=='UNAVAILABLE')return {...result,capturedAt:new Date(cached.at).toISOString(),requests:0,cacheHit:true,cacheAgeMs:now-cached.at,quotaAtFetch:cached.quota};
  }
  cache.delete(input.sport);
  return {...fail('NO_FRESH_CACHED_SNAPSHOT'),requests:0,cacheHit:false};
 }
 async function snapshot(input){
  const cached=cachedSnapshot(input);
  if(cached.reason!=='NO_FRESH_CACHED_SNAPSHOT')return cached;
  if(busy||clock()-lastAttempt<60000)return fail('LOCAL_REQUEST_COOLDOWN');
  busy=true;lastAttempt=clock();let requests=0;
  try{
   requests++;const usage=await jsonRequest(fetcher,env.SPORTSGAMEODDS_API_KEY,'account/usage',65536);
   const {reason,quota}=quotaSnapshot(usage);if(reason)return {...fail(reason),requests,quotaAtFetch:quota};
   const params=new URLSearchParams({leagueID:input.sport,type:'match',started:'false',finalized:'false',cancelled:'false',oddsAvailable:'true',bookmakerID:BOOKS.join(','),limit:'1',includeAltLines:'false'});
   requests++;const data=await jsonRequest(fetcher,env.SPORTSGAMEODDS_API_KEY,'events?'+params,4*1024*1024);
   const at=clock(),result=extract(data,input.sport,at,input.bookmaker);
   if(result.status!=='UNAVAILABLE')cache.set(input.sport,{data,at,quota});
   return {...result,requests,cacheHit:false,cacheAgeMs:0,quotaAtFetch:quota};
  }catch(e){return {...fail(/^PROVIDER_|^INVALID_PROVIDER_/.test(e.message)?e.message:'PROVIDER_REQUEST_FAILED'),requests};}finally{busy=false;}
 }
 return {enabled,snapshot,cachedSnapshot};
}
module.exports={createMarketSource,extract,usageGate};
