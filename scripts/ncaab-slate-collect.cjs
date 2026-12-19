'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {scheduled}=require('./ncaab-availability-probe.cjs');
const {collect,classify}=require('./ncaab-current-season.cjs');
const {profiles}=require('./ncaab-history-foundation.cjs');
const progress=require('./ncaab-slate-progress.cjs');
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
function cachedCounts(dir,season){
 const counts=new Map();
 if(!fs.existsSync(dir))return counts;
 for(const file of fs.readdirSync(dir).filter(x=>new RegExp('^game-'+season+'-[1-9]\\d*\\.json$').test(x))){
  try{
   const raw=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8')),c=raw?.header?.competitions;
   if(!Array.isArray(c)||c.length!==1||c[0].status?.type?.name!=='STATUS_FINAL'||c[0].status.type.completed!==true)continue;
   const ids=c[0].competitors?.map(x=>x.team?.id);
   if(!Array.isArray(ids)||ids.length!==2||new Set(ids).size!==2||ids.some(x=>typeof x!=='string'||!/^\d+$/.test(x)))continue;
   for(const id of ids)counts.set(id,(counts.get(id)??0)+1);
  }catch{} // Cache counts only prioritize requests, not evidence.
 }
 return counts;
}
function choose(games,counts,max=2){
 const used=new Set(),out=[];
 const ranked=[...games].sort((a,b)=>((counts.get(a.home)??0)+(counts.get(a.away)??0))-((counts.get(b.home)??0)+(counts.get(b.away)??0))||a.start.localeCompare(b.start)||a.gameId.localeCompare(b.gameId));
 for(const g of ranked){if(used.has(g.home)||used.has(g.away))continue;out.push(g);used.add(g.home);used.add(g.away);if(out.length===max)break;}
 return out;
}
function boundedFetcher(fetcher=fetch,budget=32,onRateLimit=()=>{}){
 let requests=0,reused=0,stopped=false;const shared=new Map();
 async function get(url,opts){
  const u=new URL(url),share=u.pathname.endsWith('/scoreboard')||u.pathname.endsWith('/injuries');
  if(share&&shared.has(url)){reused++;return shared.get(url).clone();}
  if(stopped||requests>=budget)return new Response('{}',{status:429});
  requests++;
  const r=await fetcher(url,opts);
  if(r.status===429){stopped=true;onRateLimit();}
  if(share&&r.ok)shared.set(url,r.clone());
  return r;
 }
 return {get,stats:()=>({requests,sharedResponses:reused,rateLimited:stopped,budget})};
}
function mergeRows(results){
 const rows=new Map(),evidence=new Map();
 for(const r of results){
  for(const row of r.rows){
   const key=row.gameId+':'+row.playerKey,old=rows.get(key);
   if(old&&JSON.stringify(old)!==JSON.stringify(row))throw Error('CROSS_MATCHUP_ROW_CONFLICT:'+key);
   rows.set(key,row);
  }
  for(const [key,v] of r.teamEvidence){const old=evidence.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(v))throw Error('CROSS_MATCHUP_TEAM_CONFLICT:'+key);evidence.set(key,v);}
 }
 const values=[...rows.values()];if(profiles(values).status==='UNAVAILABLE')throw Error('MERGED_HISTORY_INVALID');
 return {rows:values,teamEvidence:evidence};
}
async function main(){
 const clock=Date.now,date=day(clock()),season=Number(date.slice(0,4))+(Number(date.slice(5,7))>=8?1:0);
 const dir='.ncaab-current-cache',ledger=progress.load(dir,date),reservation=progress.reserve(ledger,clock());
 if(!reservation.allowed){console.log('NCAAB_SLATE_AUDIT',JSON.stringify({status:reservation.reason,date,requests:0,dailyUsed:ledger.used,dailyBudget:progress.LIMIT,cooldownUntil:ledger.cooldownUntil,productionEnabled:false}));return;}
 progress.save(dir,ledger); // A crashed run conservatively retains its reserved budget.
 const counts=cachedCounts(dir,season),source=boundedFetcher(fetch,reservation.budget,()=>{progress.throttle(ledger,clock());progress.save(dir,ledger);});
 const res=await source.get(BASE+'scoreboard?groups=50&limit=100&dates='+date.replaceAll('-',''),{signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'});
 if(!res.ok)throw Error('SCOREBOARD_HTTP_'+res.status);
 const reader=res.body?.getReader();if(!reader)throw Error('SCOREBOARD_BODY_MISSING');let bytes=0,body='';const dec=new TextDecoder();try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('SCOREBOARD_BODY_LIMIT');}body+=dec.decode(value,{stream:true});}body+=dec.decode();}finally{reader.releaseLock();}
 const raw=JSON.parse(body),slate=scheduled(raw,{date,now:clock()});
 if(!['SCHEDULED_EVENT_EVIDENCE','NO_VERIFIED_UPCOMING_EVENTS'].includes(slate.status))throw Error('SCOREBOARD_UNVERIFIED:'+slate.status);
 const eligible=slate.games.filter(g=>progress.eligible(ledger,g.gameId));
 const selected=choose(eligible,counts);
 const results=[];
 for(const event of selected){
  if(source.stats().rateLimited)break;
  progress.begin(ledger,event.gameId);progress.save(dir,ledger);
  const q=await collect({dir,fetcher:source.get,eventId:event.gameId,limitPerTeam:5});
  results.push(q);
  progress.finish(ledger,event.gameId,q.report.status==='BOUNDED_CURRENT_SEASON_READY');progress.save(dir,ledger);
 }
 const merged=mergeRows(results),{createResearch}=require('./ncaab-research.cjs'),{NBA_STATS}=require('./nba-history-foundation');
 const report=[];
 for(const q of results){
  const roster=q.snapshot?classify(q.snapshot,merged.rows.filter(r=>r.date<day(Date.parse(q.snapshot.event.start))),[]):[];
  let verifiedReports=0,contextReady=0;
  if(q.snapshot&&merged.rows.length){
   const engine=createResearch(merged.rows,{teamEvidence:merged.teamEvidence,liveEvidence:q.snapshot});
   for(const p of roster.filter(r=>r.ready))for(const stat of Object.keys(NBA_STATS)){
    const v=engine.run({playerKey:p.playerKey,opponent:p.opponent,gameId:q.snapshot.event.gameId,asOf:day(Date.parse(q.snapshot.event.start)),asOfTime:q.snapshot.observedAt,stat,line:1.5});
    assert.equal(v.deepDive.currentTeam.games,p.currentTeamConsecutiveAppearances);assert.equal(v.projection_enabled,false);
    verifiedReports++;if(v.scenarios.liveContext.rosterMembership===true)contextReady++;
   }
  }
  report.push({event:q.report.event,status:q.report.status,selected:q.report.selected,completed:q.report.completed,cachedGames:q.report.reused,rosterPlayers:roster.length,readyPlayers:roster.filter(r=>r.ready).length,verifiedReports,contextReady,diagnostics:q.report.diagnostics,schedules:q.report.schedules.map(s=>({team:s.team,status:s.status,reason:s.reason??null,eligibleGames:s.eligibleGames}))});
 }
 const stats=source.stats();assert.ok(stats.requests<=32);
 progress.settle(ledger,stats.requests,reservation.budget);progress.save(dir,ledger);
 console.log('NCAAB_SLATE_AUDIT',JSON.stringify({status:!eligible.length?'NO_ELIGIBLE_MATCHUPS':report.length&&report.every(r=>r.status==='BOUNDED_CURRENT_SEASON_READY')?'BOUNDED_SLATE_READY':'SLATE_INCOMPLETE',date,season,upcoming:slate.games.length,eligible:eligible.length,dailyUsed:ledger.used,dailyBudget:progress.LIMIT,cooldownUntil:ledger.cooldownUntil,completedEventsToday:Object.values(ledger.events).filter(e=>e.complete).length,selected: selected.map(g=>({...g,cachedTeamGames:[counts.get(g.home)??0,counts.get(g.away)??0]})),matchups:report,uniqueGames:new Set(merged.rows.map(r=>r.gameId)).size,appearances:merged.rows.length,cacheTeamsBefore:counts.size,cacheTeamsAfter:cachedCounts(dir,season).size,...stats,fullSeasonVerified:false,productionEnabled:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={choose,boundedFetcher,mergeRows,cachedCounts};
