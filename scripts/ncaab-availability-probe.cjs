'use strict';
// Read-only diagnostics; no implied availability from an absent injury or roster entry.
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const keys=x=>x&&typeof x==='object'&&!Array.isArray(x)?Object.keys(x).sort():[];
const list=x=>Array.isArray(x)?x:[];
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
function sides(c){
 const a=list(c?.competitors),home=a.filter(r=>r.homeAway==='home'),away=a.filter(r=>r.homeAway==='away');
 if(a.length!==2||home.length!==1||away.length!==1||!id(home[0].team?.id)||!id(away[0].team?.id)||home[0].team.id===away[0].team.id)return null;
 return {home:home[0].team.id,away:away[0].team.id};
}
const pre=s=>s?.type?.state==='pre'&&s.type.name==='STATUS_SCHEDULED'&&s.type.completed===false;
function scheduled(raw,{date,now}){
 const seen=new Set(),games=[],events=list(raw?.events);
 if(!Array.isArray(raw?.events))return {status:'INVALID_SCOREBOARD',events:0,games:[]};
 for(const e of events){
  if(!id(e?.id)||seen.has(e.id))return {status:'EVENT_IDENTITY_CONFLICT',events:events.length,games:[]};
  seen.add(e.id);
  const c=list(e.competitions),s=sides(c[0]),start=Date.parse(e.date);
  if(c.length!==1||c[0].id!==e.id||!s||!pre(e.status)||!pre(c[0].status)||!Number.isFinite(start)||start<=now||Date.parse(c[0].date)!==start||day(start)!==date)continue;
  games.push({gameId:e.id,start:new Date(start).toISOString(),...s});
 }
 return {status:games.length?'SCHEDULED_EVENT_EVIDENCE':'NO_VERIFIED_UPCOMING_EVENTS',events:events.length,games:games.sort((a,b)=>a.start.localeCompare(b.start)||a.gameId.localeCompare(b.gameId))};
}
function roster(raw,team){
 const athletes=list(raw?.athletes),groups=athletes.flatMap(a=>Array.isArray(a?.items)?a.items:[a]);
 const teamMatched=raw?.team?.id===team;
 const season=raw?.season?.year??null,seen=new Set(),invalid=groups.filter(a=>!id(a?.id)||typeof a.displayName!=='string'||!a.displayName.trim()).length;
 let duplicates=0;for(const a of groups){if(id(a?.id)){if(seen.has(a.id))duplicates++;seen.add(a.id);}}
 const valid=teamMatched&&groups.length>0&&!invalid&&!duplicates;
 return {status:valid?'ROSTER_IDENTITY_OBSERVED':'ROSTER_UNVERIFIED',team,teamMatched,season,entries:groups.length,invalid,duplicates,keys:keys(raw),athleteKeys:keys(groups[0]),ids:valid?seen:new Set(),confirmedAvailable:false};
}
function injuries(raw,rosters=[]){
 const groups=list(raw?.injuries),byTeam=new Map(rosters.filter(r=>r.status==='ROSTER_IDENTITY_OBSERVED').map(r=>[r.team,r.ids]));
 let entries=0,identified=0,matched=0,dated=0,duplicates=0;const seen=new Set(),statuses=Object.create(null);
 for(const g of groups)for(const e of list(g?.injuries)){
  entries++;const team=g?.team?.id,player=e?.athlete?.id,status=e?.status;
  if(typeof status==='string')statuses[status]=(statuses[status]??0)+1;
  if(typeof e?.date==='string'&&Number.isFinite(Date.parse(e.date)))dated++;
  if(!id(team)||!id(player))continue;
  identified++;const k=team+':'+player;if(seen.has(k)){duplicates++;continue;}seen.add(k);
  if(byTeam.get(team)?.has(player))matched++;
 }
 return {status:Array.isArray(raw?.injuries)?'INJURY_SCHEMA_OBSERVED':'INJURY_SCHEMA_UNVERIFIED',groups:groups.length,entries,identified,exactRosterMatches:matched,dated,duplicates,statuses,keys:keys(raw),groupKeys:keys(groups[0]),entryKeys:keys(list(groups[0]?.injuries)[0]),verifiedComplete:false,verifiedFresh:false};
}
function eventSummary(raw,event){
 const h=raw?.header,c=list(h?.competitions),s=sides(c[0]);
 const matched=h?.id===event.gameId&&c.length===1&&c[0].id===event.gameId&&s?.home===event.home&&s?.away===event.away&&Date.parse(c[0].date)===Date.parse(event.start)&&pre(c[0].status);
 return {status:matched?'PREGAME_CONTEXT_OBSERVED':'PREGAME_CONTEXT_UNVERIFIED',matched,keys:keys(raw),headerKeys:keys(h),competitionKeys:keys(c[0]),boxscoreKeys:keys(raw?.boxscore),injuryGroups:list(raw?.injuries).length,playerBoxGroups:list(raw?.boxscore?.players).length,lineupKeys:keys(raw?.lineups),confirmedLineup:false,verifiedAvailability:false};
}
async function probe({fetcher=fetch,clock=Date.now,eventId=null,onEvidence=null,pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 let requests=0;const diagnostics=[];
 async function get(label,path){
  if(requests>=6)throw Error('REQUEST_BUDGET_EXCEEDED');
  if(requests)await pause(300);requests++;
  try{
   const response=await fetcher(BASE+path,{signal:AbortSignal.timeout(12000),credentials:'omit',redirect:'error'});
   if(!response.ok){diagnostics.push({label,status:'HTTP_'+response.status});return null;}
   const reader=response.body?.getReader();if(!reader)throw Error('BODY_MISSING');
   const dec=new TextDecoder();let size=0,body='';
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=dec.decode(value,{stream:true});}body+=dec.decode();}finally{reader.releaseLock();}
   const raw=JSON.parse(body);diagnostics.push({label,status:'JSON_OBSERVED',bytes:size});if(onEvidence)onEvidence(label,raw,new Date(clock()).toISOString());return raw;
  }catch(e){diagnostics.push({label,status:'SOURCE_UNAVAILABLE',reason:String(e.message).slice(0,100)});return null;}
 }
 const now=clock(),dates=[day(now),day(now+86400000)];let games=[],scoreboards=[];
 for(const date of [...new Set(dates)]){
  const raw=await get('scoreboard:'+date,'scoreboard?groups=50&limit=100&dates='+date.replaceAll('-',''));
  const s=scheduled(raw,{date,now:clock()});scoreboards.push({date,status:s.status,events:s.events,upcoming:s.games.length});games=eventId===null?s.games:s.games.filter(g=>g.gameId===eventId);if(games.length)break;
 }
 const event=games[0]??null,rosters=[];let summary=null;
 if(event){
  for(const team of [event.home,event.away])rosters.push(roster(await get('roster:'+team,'teams/'+team+'/roster'),team));
  summary=eventSummary(await get('summary:'+event.gameId,'summary?event='+event.gameId),event);
 }
 const injury=injuries(await get('injuries','injuries'),rosters);
 return {status:'SOURCE_PROBE_COMPLETED',asOf:new Date(clock()).toISOString(),requests,scoreboards,event,rosters:rosters.map(({ids,...r})=>r),summary,injury,diagnostics,availabilityVerified:false,confirmedLineup:false,projection_enabled:false,productionEnabled:false};
}
if(require.main===module)probe().then(r=>console.log('NCAAB_AVAILABILITY_PROBE',JSON.stringify(r))).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={scheduled,roster,injuries,eventSummary,probe};
