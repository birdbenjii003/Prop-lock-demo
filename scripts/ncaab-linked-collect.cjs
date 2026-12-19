'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {probe,scheduled}=require('./ncaab-availability-probe.cjs');
const {teamSchedule}=require('./ncaab-current-season.cjs');
const {buildSnapshot}=require('./ncaab-live-context.cjs');
const {loadCache,createCachedResearch}=require('./ncaab-current-cache-research.cjs');
const {normalize}=require('./ncaab-history-foundation.cjs');
const {boundedFetcher}=require('./ncaab-slate-collect.cjs');
const progress=require('./ncaab-slate-progress.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const other=(g,t)=>g.home===t?g.away:g.away===t?g.home:null;
function selectMatchup(events,games,date){
 const counts=new Map();for(const g of games.filter(g=>g.date<date))for(const t of [g.home,g.away])counts.set(t,(counts.get(t)??0)+1);
 const score=g=>[Math.min(counts.get(g.home)??0,counts.get(g.away)??0),(counts.get(g.home)??0)+(counts.get(g.away)??0)];
 return [...events].sort((a,b)=>score(b)[0]-score(a)[0]||score(b)[1]-score(a)[1]||a.start.localeCompare(b.start)||a.gameId.localeCompare(b.gameId))[0]??null;
}
function planExposures(games,opponent,cached,date,limit=8){
 const before=games.filter(g=>g.date<date&&other(g,opponent)).sort((a,b)=>b.start.localeCompare(a.start)||a.id.localeCompare(b.id)).slice(0,limit);
 const counts=(team,cutoff)=>cached.filter(g=>g.date<cutoff&&other(g,team)).length;
 return before.map(g=>({game:g,peerTeam:other(g,opponent),cachedBaseline:counts(other(g,opponent),g.date)})).sort((a,b)=>b.cachedBaseline-a.cachedBaseline||b.game.start.localeCompare(a.game.start)||a.game.id.localeCompare(b.game.id));
}
function baselinePackage(schedule,exposure,known){
 const games=schedule.games.filter(g=>g.date<exposure.game.date&&other(g,exposure.peerTeam)).slice(0,5);
 if(schedule.status!=='TEAM_SCHEDULE_OBSERVED'||games.length<5)return null;
 const all=new Map([exposure.game,...games].map(g=>[g.id,g]));
 return {games:[...all.values()],missing:[...all.keys()].filter(id=>!known.has(id)).length};
}
function summarize(cache,snapshot,focal){
 const engine=createCachedResearch(cache,{liveEvidence:snapshot}),opponent=other(snapshot.event,focal),asOf=day(Date.parse(snapshot.event.start)),out={};
 for(const stat of Object.keys(NBA_STATS)){
  const x=out[stat]={roster:0,ownReady:0,opponentReady:0,peerReady:0,baselineEligible:0,matchedAppearances:0,contextReady:0};
  for(const p of snapshot.teams[focal].players){
   x.roster++;const q=engine.run({playerKey:p.playerKey,opponent,gameId:snapshot.event.gameId,asOf,asOfTime:snapshot.observedAt,stat,line:1.5});
   if(!q.deepDive||q.deepDive.historicalTeam!==focal||q.deepDive.currentTeam.games<5)continue;
   assert.equal(q.projection_enabled,false);x.ownReady++;
   x.opponentReady+=Number(q.traitMatch.opponentGameContext.sourceTeamContext.all.games>=5);
   x.peerReady+=Number(q.traitMatch.status==='DESCRIPTIVE_TRAIT_MATCH');
   x.baselineEligible+=q.traitMatch.peerFunnel.baselineEligible;x.matchedAppearances+=q.traitMatch.peerSample.appearances;
   x.contextReady+=Number(q.scenarios.liveContext.rosterMembership===true);
  }
 }
 return out;
}
async function main(){
 const clock=Date.now,date=day(clock()),season=Number(date.slice(0,4))+(Number(date.slice(5,7))>=8?1:0),dir='.ncaab-current-cache';
 const ledger=progress.load(dir,date),reservation=progress.reserve(ledger,clock());
 if(!reservation.allowed){console.log('NCAAB_LINKED_AUDIT',JSON.stringify({status:reservation.reason,requests:0,dailyUsed:ledger.used,productionEnabled:false}));return;}
 progress.save(dir,ledger);
 const source=boundedFetcher(fetch,reservation.budget,()=>{progress.throttle(ledger,clock());progress.save(dir,ledger);}),diagnostics=[];
 const before=loadCache({dir,season}),known=new Set(before.games.map(g=>g.id)),knownGames=new Map(before.games.map(g=>[g.id,g]));let added=0,reused=0;
 async function get(label,url){
  if(source.stats().rateLimited||source.stats().requests>=reservation.budget)return null;
  try{
   await new Promise(r=>setTimeout(r,300));const response=await source.get(BASE+url,{signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'});
   if(!response.ok)throw Error('HTTP_'+response.status);
   const reader=response.body?.getReader();if(!reader)throw Error('BODY_MISSING');let bytes=0,body='';const dec=new TextDecoder();
   try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=dec.decode(value,{stream:true});}body+=dec.decode();}finally{reader.releaseLock();}
   return JSON.parse(body);
  }catch(e){diagnostics.push({label,reason:String(e.message).slice(0,120)});return null;}
 }
 const board=await get('scoreboard','scoreboard?groups=50&limit=100&dates='+date.replaceAll('-','')),slate=scheduled(board,{date,now:clock()});
 const event=selectMatchup(slate.games,before.games,date);
 const finish=(data)=>{const stats=source.stats();progress.settle(ledger,stats.requests,reservation.budget);progress.save(dir,ledger);console.log('NCAAB_LINKED_AUDIT',JSON.stringify({...data,requests:stats.requests,rateLimited:stats.rateLimited,dailyUsed:ledger.used,diagnostics,productionEnabled:false}));};
 if(!event){finish({status:'NO_VERIFIED_TARGET_EVENT',upcoming:slate.games.length});return;}
 const raw=new Map(),p=await probe({fetcher:source.get,eventId:event.gameId,onEvidence:(label,payload,observedAt)=>raw.set(label,{raw:payload,observedAt})}),snapshot=buildSnapshot(p.event,raw,p.asOf);
 if(!snapshot||!Object.keys(snapshot.teams).length){finish({status:'TARGET_ROSTER_UNVERIFIED',event,probe:p.diagnostics});return;}
 const teamCount=t=>before.games.filter(g=>g.date<date&&other(g,t)).length;
 const focal=Object.keys(snapshot.teams).sort((a,b)=>teamCount(b)-teamCount(a)||a.localeCompare(b))[0],opponent=other(event,focal),schedules=new Map();
 async function getSchedule(team){
  if(schedules.has(team))return schedules.get(team);
  const raw=await get('schedule:'+team,'teams/'+team+'/schedule?season='+season),s=teamSchedule(raw,team,{season,now:clock()});
  if(s.status!=='TEAM_SCHEDULE_OBSERVED')diagnostics.push({label:'schedule:'+team,reason:s.reason});
  schedules.set(team,s);return s;
 }
 async function ensure(g){
  if(known.has(g.id)){const old=knownGames.get(g.id);if(old.start!==g.start||old.home!==g.home||old.away!==g.away){diagnostics.push({label:'cache:'+g.id,reason:'CACHED_EVENT_CONTEXT_CONFLICT'});return false;}reused++;return true;}
  const raw=await get('summary:'+g.id,'summary?event='+g.id);if(!raw)return false;
  const q=normalize(raw,g,{now:clock()});if(q.status!=='NORMALIZED_BOX_SCORE'){diagnostics.push({label:'summary:'+g.id,reason:q.reason??q.status});return false;}
  const file=path.join(dir,'game-'+season+'-'+g.id+'.json');fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);
  known.add(g.id);knownGames.set(g.id,g);added++;return true;
 }
 const initial=summarize(before,snapshot,focal),own=await getSchedule(focal),opp=await getSchedule(opponent);
 // Collect recent focal and opponent games first to support the basic current-team and team-context gates.
 for(const s of [own,opp])for(const g of s.games.filter(g=>g.date<date).slice(0,5))await ensure(g);
 const exposures=planExposures(opp.games,opponent,before.games,date),packages=[];let scheduleProbes=0;
 for(const e of exposures){
  if(source.stats().rateLimited||source.stats().requests>=reservation.budget-1||scheduleProbes>=5)break;
  const existing=schedules.has(e.peerTeam);const s=await getSchedule(e.peerTeam);if(!existing)scheduleProbes++;
  const bundle=baselinePackage(s,e,known);
  if(!bundle){packages.push({exposure:e.game.id,peerTeam:e.peerTeam,status:'BASELINE_UNAVAILABLE'});continue;}
  if(bundle.missing>reservation.budget-source.stats().requests){packages.push({exposure:e.game.id,peerTeam:e.peerTeam,status:'BUDGET_DEFERRED',missing:bundle.missing});continue;}
  const result=[];for(const g of bundle.games)result.push(await ensure(g));
  packages.push({exposure:e.game.id,peerTeam:e.peerTeam,status:result.every(Boolean)?'LINKED_PACKAGE_COLLECTED':'LINKED_PACKAGE_INCOMPLETE',missing:bundle.missing});
 }
 const after=loadCache({dir,season}),final=summarize(after,snapshot,focal);
 finish({status:'BOUNDED_OPPONENT_LINKED_AUDIT',event,focal,opponent,season,beforeGames:before.games.length,afterGames:after.games.length,added,reused,packages,initial,final,fullSeasonVerified:false,calibrationVerified:false,confirmedAvailability:false});
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={selectMatchup,planExposures,baselinePackage};
