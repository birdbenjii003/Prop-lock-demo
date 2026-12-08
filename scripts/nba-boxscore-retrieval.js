'use strict';
const {nbaBoxscoreNormalize}=require('./nba-boxscore-foundation');
function nbaBoxscoreReader({fetcher=fetch,clock=Date.now,maxRequests=20,storage=null}={}){
 if(!Number.isInteger(maxRequests)||maxRequests<1||maxRequests>20)throw Error('Invalid request budget');
 const cache=new Map(),pending=new Map(),failures=new Map();let requests=0;
 // Store bounded original responses locally; normalize again on every restored read.
 const prefix='prop-lock-nba-final-v1:';
 const storageKey=key=>prefix+key;
 function restore(key,game){
  if(!storage)return null;
  try{const raw=storage.getItem(storageKey(key));if(!raw||raw.length>300000)return null;const entry=JSON.parse(raw);if(!Number.isFinite(entry.at)||entry.at>clock()||clock()-entry.at>7*86400000)return null;const x=nbaBoxscoreNormalize(entry.raw,game,{now:clock()});return x.status==='NORMALIZED_BOX_SCORE'&&x.pace&&x.history?.length?x:null;}catch(e){return null;}
 }
 function retain(key,raw){
  if(!storage)return;
  try{const value=JSON.stringify({at:clock(),raw});if(value.length>300000)return;
   const keys=[];for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(prefix))keys.push(k);}
   // FIFO eviction; never delete unrelated application storage.
   while(keys.length>=12){const k=keys.shift();storage.removeItem(k);}
   storage.setItem(storageKey(key),value);
  }catch(e){/* Storage unavailable or full: session cache remains usable. */}
 }
 const unavailable=reason=>({status:'UNAVAILABLE',reason});
 async function load(game){
  const now=clock();
  if(typeof game?.id!=='string'||!/^\d+$/.test(game.id)||game.status!=='FINAL'||!Number.isFinite(Date.parse(game.start))||Date.parse(game.start)>=now)return unavailable('INVALID_FINAL_GAME');
  const key=JSON.stringify([game.id,game.start,game.home,game.away]);
  if(cache.has(key))return cache.get(key);
  if(pending.has(key))return pending.get(key);
  const saved=restore(key,game);if(saved){cache.set(key,saved);return saved;}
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
    const raw=JSON.parse(body),normalized=nbaBoxscoreNormalize(raw,game,{now:clock()});
    if(normalized.status==='NORMALIZED_BOX_SCORE'){cache.set(key,normalized);if(normalized.pace&&normalized.history?.length)retain(key,raw);}
    else failures.set(key,clock()+60000);
    return normalized;
   }catch(e){failures.set(key,clock()+60000);return unavailable('PROVIDER_UNAVAILABLE');}
   finally{clearTimeout(timer);}
  })();
  pending.set(key,task);
  try{return await task;}finally{pending.delete(key);}
 }
 async function collect(schedule,{limit=10,active=()=>true,backfill=false}={}){
  const now=clock(),team=schedule?.team;
  if(!Number.isInteger(limit)||limit<1||limit>10||schedule?.provider!=='ESPN'||typeof team!=='string'||!Array.isArray(schedule.games)||!Number.isFinite(Date.parse(schedule.fetchedAt))||Date.parse(schedule.fetchedAt)>now||now-Date.parse(schedule.fetchedAt)>3600000)return unavailable('SCHEDULE_UNVERIFIED');
  const games=schedule.games.filter(g=>g.status==='FINAL'&&Date.parse(g.start)<now).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).slice(0,limit);
  if(new Set(schedule.games.map(g=>g.id)).size!==schedule.games.length||schedule.games.some(g=>![g.home,g.away].includes(team)))return unavailable('SCHEDULE_IDENTITY_CONFLICT');
  const pace=[],participation=[],history=[],results=[];
  for(const g of games){
   if(!active())return unavailable('COLLECTION_CANCELLED');
   const x=await load(g);results.push({gameId:g.id,status:x.status,reason:x.reason||null,diagnostic:x.diagnostic||null,pace:!!x.pace,participation:!!x.participation?.[team]});
   if(x.pace)pace.push(x.pace);
   if(Array.isArray(x.history))history.push(...x.history.filter(r=>r.team===team));
   if(x.participation?.[team])participation.push(x.participation[team]);
  }
  const allFinals=schedule.games.filter(g=>g.status==='FINAL'&&Date.parse(g.start)<now).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
  const covered=new Set(results.filter(r=>r.status==='NORMALIZED_BOX_SCORE').map(r=>r.gameId));
  if(backfill&&active()){
   for(const g of allFinals.slice(limit)){
    if(!active())break;
    if(![g.home,g.away].includes(team))continue;
    const x=await load(g);
    if(x.status!=='NORMALIZED_BOX_SCORE')continue;
    covered.add(g.id);
    if(Array.isArray(x.history))history.push(...x.history.filter(r=>r.team===team));
    if(x.participation?.[team])participation.push(x.participation[team]);
   }
  }
  const coverage={observedFinals:allFinals.length,normalizedGames:covered.size,missingGames:allFinals.filter(g=>!covered.has(g.id)).map(g=>g.id),scheduleCompletenessVerified:false};
  const fetchedAt=new Date(clock()).toISOString();
  return {status:'DESCRIPTIVE_COLLECTION',team,requestedGames:games.length,results,history,coverage,pace:{provider:'ESPN',team,fetchedAt,games:pace},participation:{provider:'ESPN',team,games:participation},projection_enabled:false};
 }
 return {load,collect,requestCount:()=>requests};
}
module.exports={nbaBoxscoreReader};
