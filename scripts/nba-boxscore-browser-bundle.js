// Generated from canonical box-score modules; parity checked in CI.
(function(){'use strict';const modules={"./nba-boxscore-foundation":function(module,exports,require){
'use strict';
const aliases={GS:'GSW',NY:'NYK',NO:'NOP',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'};
const teams=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
const team=x=>aliases[x]||x;
const id=x=>typeof x==='string'&&/^\d+$/.test(x);
function nbaBoxscoreNormalize(raw,game,{now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason});
 if(!id(game?.id)||game.status!=='FINAL'||!teams.has(game.home)||!teams.has(game.away)||game.home===game.away||!Number.isFinite(Date.parse(game.start))||Date.parse(game.start)>=now)return fail('SCHEDULE_GAME_UNVERIFIED');
 const c=raw?.header?.competitions;
 if(raw?.header?.id!==game.id||!Array.isArray(c)||c.length!==1||c[0].id!==game.id||Date.parse(c[0].date)!==Date.parse(game.start)||c[0].status?.type?.name!=='STATUS_FINAL'||c[0].status.type.completed!==true)return fail('BOX_GAME_UNVERIFIED');
 const sides=c[0].competitors;
 if(!Array.isArray(sides)||sides.length!==2||sides.filter(x=>x.homeAway==='home'&&team(x.team?.abbreviation)===game.home).length!==1||sides.filter(x=>x.homeAway==='away'&&team(x.team?.abbreviation)===game.away).length!==1)return fail('BOX_TEAM_MISMATCH');
 // ESPN summary may omit status.period. Both final team linescores must
 // independently agree on the number of completed periods.
 const explicit=c[0].status.period;
 const counts=sides.map(x=>Array.isArray(x.linescores)&&x.linescores.length>=4&&x.linescores.length<=10&&x.linescores.every(y=>typeof y?.displayValue==='string'&&/^\d+$/.test(y.displayValue))?x.linescores.length:null);
 const inferred=counts[0]!==null&&counts[0]===counts[1]?counts[0]:null;
 const hasLines=sides.some(x=>x.linescores!==undefined);
 const periods=explicit===undefined?inferred:explicit;
 if(!Number.isInteger(periods)||periods<4||periods>10||(hasLines&&inferred!==periods))return {...fail('PERIODS_UNVERIFIED'),diagnostic:{explicit:explicit??null,counts,boxscoreMinutes:c[0].boxscoreMinutes??null}};

 const box=raw.boxscore;
 if(!Array.isArray(box?.teams)||box.teams.length!==2||!Array.isArray(box.players)||box.players.length!==2)return fail('BOX_SHAPE_INVALID');
 const integer=x=>typeof x==='string'&&/^\d+$/.test(x)&&Number(x)<=250?Number(x):null;
 const attempts=x=>{const m=typeof x==='string'&&x.match(/^(\d+)-(\d+)$/);return m&&Number(m[1])<=Number(m[2])&&Number(m[2])<=250?Number(m[2]):null;};
 const stats=t=>{
  const a=box.teams.filter(x=>team(x.team?.abbreviation)===t);
  if(a.length!==1||!Array.isArray(a[0].statistics))return null;
  const get=n=>{const v=a[0].statistics.filter(x=>x.name===n);return v.length===1?v[0].displayValue:null;};
  const s={fga:attempts(get('fieldGoalsMade-fieldGoalsAttempted')),fta:attempts(get('freeThrowsMade-freeThrowsAttempted')),orb:integer(get('offensiveRebounds')),tov:integer(get('totalTurnovers'))};
  return Object.values(s).every(Number.isInteger)&&s.fga>0&&s.orb<=s.fga?s:null;
 };
 const homeStats=stats(game.home),awayStats=stats(game.away);
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(game.start));
 const participation={},history=[];
 const allIds=new Set();
 for(const t of [game.home,game.away]){
  const a=box.players.filter(x=>team(x.team?.abbreviation)===t);
  if(a.length!==1||!Array.isArray(a[0].statistics)||a[0].statistics.length!==1)return fail('PLAYER_BOX_SHAPE_INVALID');
  const s=a[0].statistics[0],keys=s.keys;
  if(!Array.isArray(keys)||new Set(keys).size!==keys.length||!Array.isArray(s.athletes))return fail('PLAYER_STAT_SCHEMA_INVALID');
  const players=[];
  for(const p of s.athletes){
   const pid=p.athlete?.id;
   if(!id(pid)||allIds.has(pid))return fail('PLAYER_ID_INVALID');
   allIds.add(pid);
   if(p.didNotPlay===true){players.push({id:pid,participation:'DNP',minutes:0});continue;}
   const get=k=>keys.includes(k)&&Array.isArray(p.stats)?p.stats[keys.indexOf(k)]:null;
   const m=get('minutes'),match=typeof m==='string'&&m.match(/^(\d+):(\d{2})$/);
   const minutes=match&&Number(match[2])<60?Number(match[1])+Number(match[2])/60:integer(m);
   const fga=attempts(get('fieldGoalsMade-fieldGoalsAttempted')),fta=attempts(get('freeThrowsMade-freeThrowsAttempted')),tov=integer(get('turnovers'));
   if(p.didNotPlay!==false||!Number.isFinite(minutes)||minutes<=0||minutes>48+5*(periods-4)||![fga,fta,tov].every(v=>Number.isInteger(v)&&v<=100)){players.push({id:pid,participation:'UNKNOWN',minutes:null});continue;}
   players.push({id:pid,participation:'PLAYED',minutes,fga,fta,tov});
   const made=get('threePointFieldGoalsMade-threePointFieldGoalsAttempted');
   const threes=attempts(made)===null?null:Number(made.split('-')[0]);
   const values={points:integer(get('points')),rebounds:integer(get('rebounds')),assists:integer(get('assists')),threes,steals:integer(get('steals')),blocks:integer(get('blocks')),turnovers:tov};
   const name=p.athlete?.displayName;
   if(typeof name==='string'&&name.trim()&&Object.values(values).every(Number.isInteger)&&threes*3<=values.points)history.push({playerId:pid,gameId:game.id,name,team:t,opponent:t===game.home?game.away:game.home,date,completed:true,minutes,...values});
  }
  participation[t]={gameId:game.id,date,team:t,status:'FINAL',players};
 }
 return {status:'NORMALIZED_BOX_SCORE',gameId:game.id,diagnostic:{periods,periodSource:explicit===undefined?'MATCHED_FINAL_LINESCORES':'STATUS_PERIOD',teamStatNames:box.teams.map(t=>t.statistics?.map(v=>v.name)),playerKeys:box.players.map(t=>t.statistics?.map(v=>v.keys)),participationCounts:Object.fromEntries(Object.entries(participation).map(([t,g])=>[t,g.players.reduce((a,p)=>(a[p.participation]=(a[p.participation]||0)+1,a),{})]))},pace:homeStats&&awayStats?{gameId:game.id,start:game.start,home:game.home,away:game.away,periods,homeStats,awayStats}:null,participation,history,projection_enabled:false};
}
module.exports={nbaBoxscoreNormalize};

},
"./nba-boxscore-retrieval":function(module,exports,require){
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

}};const cache={};function require(id){if(cache[id])return cache[id].exports;if(!Object.hasOwn(modules,id))throw Error('Unknown module '+id);const m={exports:{}};cache[id]=m;modules[id](m,m.exports,require);return m.exports;}window.nbaBoxscoreReader=require('./nba-boxscore-retrieval').nbaBoxscoreReader;})();
