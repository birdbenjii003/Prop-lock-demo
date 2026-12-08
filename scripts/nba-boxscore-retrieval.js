'use strict';
const {nbaBoxscoreNormalize}=require('./nba-boxscore-foundation');
function nbaBoxscoreReader({fetcher=fetch,clock=Date.now,maxRequests=20}={}){
 if(!Number.isInteger(maxRequests)||maxRequests<1||maxRequests>20)throw Error('Invalid request budget');
 const cache=new Map(),pending=new Map(),failures=new Map();let requests=0;
 const unavailable=reason=>({status:'UNAVAILABLE',reason});
 async function load(game){
  const now=clock();
  if(typeof game?.id!=='string'||!/^\d+$/.test(game.id)||game.status!=='FINAL'||!Number.isFinite(Date.parse(game.start))||Date.parse(game.start)>=now)return unavailable('INVALID_FINAL_GAME');
  const key=JSON.stringify([game.id,game.start,game.home,game.away]);
  if(cache.has(key))return cache.get(key);
  if(pending.has(key))return pending.get(key);
  if(failures.get(key)>now)return unavailable('RETRY_BACKOFF');
  if(requests>=maxRequests||pending.size>=2)return unavailable('REQUEST_BUDGET');
  requests++;
  const task=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
   try{
    const response=await fetcher('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event='+game.id,{signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'});
    if(!response.ok)throw Error('HTTP_'+response.status);
    const reader=response.body?.getReader();if(!reader)throw Error('BODY_MISSING');
    let bytes=0,body='';const decoder=new TextDecoder();
    try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
    const normalized=nbaBoxscoreNormalize(JSON.parse(body),game,{now:clock()});
    if(normalized.status==='NORMALIZED_BOX_SCORE')cache.set(key,normalized);
    else failures.set(key,clock()+60000);
    return normalized;
   }catch(e){failures.set(key,clock()+60000);return unavailable('PROVIDER_UNAVAILABLE');}
   finally{clearTimeout(timer);}
  })();
  pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
 }
 async function collect(schedule,{limit=10,active=()=>true}={}){
  const now=clock(),team=schedule?.team;
  if(!Number.isInteger(limit)||limit<1||limit>10||schedule?.provider!=='ESPN'||typeof team!=='string'||!Array.isArray(schedule.games)||!Number.isFinite(Date.parse(schedule.fetchedAt))||Date.parse(schedule.fetchedAt)>now||now-Date.parse(schedule.fetchedAt)>3600000)return unavailable('SCHEDULE_UNVERIFIED');
  const games=schedule.games.filter(g=>g.status==='FINAL'&&Date.parse(g.start)<now).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).slice(0,limit);
  if(new Set(games.map(g=>g.id)).size!==games.length||games.some(g=>![g.home,g.away].includes(team)))return unavailable('SCHEDULE_IDENTITY_CONFLICT');
  const pace=[],participation=[],history=[],results=[];
  for(const g of games){
   if(!active())return unavailable('COLLECTION_CANCELLED');
   const x=await load(g);results.push({gameId:g.id,status:x.status,reason:x.reason||null,diagnostic:x.diagnostic||null,pace:!!x.pace,participation:!!x.participation?.[team]});
   if(x.pace)pace.push(x.pace);
   if(Array.isArray(x.history))history.push(...x.history.filter(r=>r.team===team));
   if(x.participation?.[team])participation.push(x.participation[team]);
  }
  const fetchedAt=new Date(clock()).toISOString();
  return {status:'DESCRIPTIVE_COLLECTION',team,requestedGames:games.length,results,history,pace:{provider:'ESPN',team,fetchedAt,games:pace},participation:{provider:'ESPN',team,games:participation},projection_enabled:false};
 }
 return {load,collect,requestCount:()=>requests};
}
module.exports={nbaBoxscoreReader};
