'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {schedule,normalize,profiles}=require('./ncaab-history-foundation.cjs');
const {probe}=require('./ncaab-availability-probe.cjs');
const {buildSnapshot}=require('./ncaab-live-context.cjs');
const {reconcile}=require('./ncaab-team-reconciliation.cjs');
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const seasonOf=date=>Number(date.slice(0,4))+(Number(date.slice(5,7))>=8?1:0);
const keys=x=>x&&typeof x==='object'?Object.keys(x).sort():[];
function teamSchedule(raw,team,{season,now}){
 const failure=reason=>({status:'SCHEDULE_UNVERIFIED',reason,team,keys:keys(raw),season:raw?.season?.year??null,games:[]});
 if(!id(team)||raw?.team?.id!==team||raw?.season?.year!==season||!Array.isArray(raw.events))return failure('TEAM_SEASON_OR_SCHEMA_MISMATCH');
 const seen=new Set(),games=[],withheld=[];
 for(const e of raw.events){
  if(!id(e?.id)||seen.has(e.id))return failure('EVENT_IDENTITY_CONFLICT');seen.add(e.id);
  const c=Array.isArray(e.competitions)&&e.competitions.length===1?e.competitions[0]:null;
  if(c?.status?.type?.name!=='STATUS_FINAL'||c.status.type.completed!==true)continue;
  const start=Date.parse(e.date);
  if(!Number.isFinite(start)||start>=now||seasonOf(day(start))!==season||c.id!==e.id||c.date!==undefined&&Date.parse(c.date)!==start){withheld.push(e.id);continue;}
  // Team schedule event date is authoritative for this candidate; final summary must independently match it.
  const q=schedule({events:[{...e,status:e.status??c.status,competitions:[{...c,date:c.date??e.date}]}]},{date:day(start),now});
  if(q.status!=='DESCRIPTIVE_SCHEDULE'||q.games.length!==1||![q.games[0].home,q.games[0].away].includes(team)){withheld.push(e.id);continue;}
  games.push(q.games[0]);
 }
 return {status:'TEAM_SCHEDULE_OBSERVED',team,season,events:raw.events.length,withheld,games:games.sort((a,b)=>b.start.localeCompare(a.start)||a.id.localeCompare(b.id)),keys:keys(raw),eventKeys:keys(raw.events[0]),competitionKeys:keys(raw.events[0]?.competitions?.[0]),completeCoverageVerified:false};
}
function select(schedules,limitPerTeam=10){
 const planned=new Map();
 for(const s of schedules){
  if(s.status!=='TEAM_SCHEDULE_OBSERVED')continue;
  for(const g of s.games.slice(0,limitPerTeam)){
   const old=planned.get(g.id);
   if(old&&(old.start!==g.start||old.home!==g.home||old.away!==g.away))throw Error('CROSS_TEAM_EVENT_CONFLICT:'+g.id);
   planned.set(g.id,g);
  }
 }
 return [...planned.values()].sort((a,b)=>b.start.localeCompare(a.start)||a.id.localeCompare(b.id));
}
function classify(snapshot,rows,priorRows){
 const latest=new Map(),current=new Map();
 for(const r of priorRows){const old=latest.get(r.playerKey);if(!old||r.date>old.date)latest.set(r.playerKey,r);}
 for(const r of rows){const a=current.get(r.playerKey)??[];a.push(r);current.set(r.playerKey,a);}
 const players=[];
 for(const r of Object.values(snapshot.teams))for(const p of r.players){
  const a=(current.get(p.playerKey)??[]).sort((x,y)=>y.date.localeCompare(x.date)||y.gameId.localeCompare(x.gameId));
  let n=0;while(n<a.length&&a[n].team===r.team)n++;
  const old=latest.get(p.playerKey);
  players.push({playerKey:p.playerKey,team:r.team,opponent:r.team===snapshot.event.home?snapshot.event.away:snapshot.event.home,priorTeam:old?.team??null,priorTeamChanged:old?old.team!==r.team:null,currentSeasonAppearances:a.length,currentTeamConsecutiveAppearances:n,ready:n>=5,transferConfirmed:false});
 }
 return players;
}
async function collect({dir='.ncaab-current-cache',fetcher=fetch,clock=Date.now,pause=ms=>new Promise(r=>setTimeout(r,ms)),limitPerTeam=10,eventId=null}={}){
 assert.ok(Number.isInteger(limitPerTeam)&&limitPerTeam>=1&&limitPerTeam<=10);
 const observed=new Map(),p=await probe({fetcher,clock,pause,eventId,onEvidence:(label,raw,observedAt)=>observed.set(label,{raw,observedAt})});
 const snapshot=buildSnapshot(p.event,observed,p.asOf);
 const rows=[],teamEvidence=new Map(),diagnostics=[],schedules=[];let requests=p.requests,reused=0,planned=[],completed=0;
 const result=()=>({snapshot,rows,teamEvidence,report:{status:snapshot&&planned.length&&completed===planned.length&&schedules.length===2&&schedules.every(s=>s.status==='TEAM_SCHEDULE_OBSERVED')?'BOUNDED_CURRENT_SEASON_READY':'CURRENT_SEASON_INCOMPLETE',season:snapshot?seasonOf(day(Date.parse(snapshot.event.start))):null,event:p.event,rosters:snapshot?Object.keys(snapshot.teams).length:0,requests,reused,selected:planned.length,completed,rows:rows.length,diagnostics,schedules:schedules.map(({games,...s})=>({...s,eligibleGames:games.length})),fullSeasonVerified:false,productionEnabled:false}});
 if(!snapshot||Object.keys(snapshot.teams).length!==2)return result();
 fs.mkdirSync(dir,{recursive:true});
 async function get(label,url){
  if(requests>=28)throw Error('REQUEST_BUDGET_EXCEEDED');
  if(requests)await pause(300);requests++;
  try{
   const response=await fetcher(BASE+url,{signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'});
   if(!response.ok)throw Error('HTTP_'+response.status);
   const reader=response.body?.getReader();if(!reader)throw Error('BODY_MISSING');
   const dec=new TextDecoder();let size=0,body='';
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=dec.decode(value,{stream:true});}body+=dec.decode();}finally{reader.releaseLock();}
   return JSON.parse(body);
  }catch(e){diagnostics.push({label,reason:String(e.message).slice(0,120)});return null;}
 }
 const season=seasonOf(day(Date.parse(snapshot.event.start)));
 for(const team of [snapshot.event.home,snapshot.event.away]){
  const raw=await get('schedule:'+team,'teams/'+team+'/schedule?season='+season);
  schedules.push(teamSchedule(raw,team,{season,now:clock()}));
 }
 planned=select(schedules.map(s=>({...s,games:s.games.filter(g=>g.date<day(Date.parse(snapshot.event.start)))})),limitPerTeam);
 for(const g of planned){
  const file=path.join(dir,'game-'+season+'-'+g.id+'.json');let raw=null,cached=false;
  if(fs.existsSync(file)){try{raw=JSON.parse(fs.readFileSync(file,'utf8'));cached=true;}catch{diagnostics.push({label:'cache:'+g.id,reason:'INVALID_CACHE_JSON'});continue;}}
  else raw=await get('summary:'+g.id,'summary?event='+g.id);
  if(!raw)continue;
  const q=normalize(raw,g,{now:clock()});
  if(q.status!=='NORMALIZED_BOX_SCORE'){diagnostics.push({label:'summary:'+g.id,reason:q.reason??q.status,diagnostic:q.diagnostic??null});continue;}
  if(cached)reused++;else{fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);}
  completed++;rows.push(...q.rows);teamEvidence.set(g.id,{...reconcile(raw,q.rows),date:g.date});
 }
 const checked=profiles(rows);if(checked.status==='UNAVAILABLE')throw Error(checked.reason);
 return result();
}
async function main(){
 const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
 const base=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(base.report.status,'BOUNDED_HISTORY_READY');assert.equal(base.report.requests,0);
 const q=await collect();assert.ok(q.report.requests<=28);
 const roster=q.snapshot?classify(q.snapshot,q.rows,base.rows):[],counts={rosterPlayers:roster.length,priorIdentityMatches:roster.filter(r=>r.priorTeam!==null).length,priorTeamChanges:roster.filter(r=>r.priorTeamChanged===true).length,currentSeasonPlayers:roster.filter(r=>r.currentSeasonAppearances>0).length,currentTeamReady:roster.filter(r=>r.ready).length,integratedReports:0};
 if(q.snapshot&&q.rows.length){
  const {createResearch}=require('./ncaab-research.cjs'),{NBA_STATS}=require('./nba-history-foundation'),engine=createResearch(q.rows,{teamEvidence:q.teamEvidence,liveEvidence:q.snapshot});
  for(const p of roster.filter(r=>r.ready))for(const stat of Object.keys(NBA_STATS)){
   const report=engine.run({playerKey:p.playerKey,opponent:p.opponent,gameId:q.snapshot.event.gameId,asOf:day(Date.parse(q.snapshot.event.start)),asOfTime:q.snapshot.observedAt,stat,line:1.5});
   assert.equal(report.deepDive.currentTeam.games,p.currentTeamConsecutiveAppearances);assert.equal(report.scenarios.liveContext.rosterMembership,true);assert.equal(report.projection_enabled,false);counts.integratedReports++;
  }
 }
 console.log('NCAAB_CURRENT_SEASON_AUDIT',JSON.stringify({...q.report,counts,priorHistoryRequests:base.report.requests}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={teamSchedule,select,classify,collect};
