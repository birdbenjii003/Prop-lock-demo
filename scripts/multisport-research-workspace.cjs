'use strict';
// Historical-only execution router. Caller supplies previously acquired data; never fetches.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {adapt,SPORTS,METHODS}=require('./research-evidence-gateway.cjs');
const {nbaHistoryFoundation,NBA_STATS}=require('./nba-history-foundation');
const {nbaThreeStep}=require('./nba-three-step');
const mlb=require('./mlb-research.cjs'),nhl=require('./nhl-research.cjs');
const ncaab=require('./ncaab-research-workspace.cjs'),ncaaf=require('./ncaaf-research-workspace.cjs');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const disabled={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,adjustedRange:null,combinedScore:null};
const fail=(sport,reason)=>({sport:SPORTS.includes(sport)?sport:null,status:'UNAVAILABLE',reason,...disabled});
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const word=v=>typeof v==='string'&&v.trim().length>0;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const nflCut=v=>obj(v)&&Number.isInteger(v.season)&&v.season>=1990&&v.season<=2100&&Number.isInteger(v.week)&&v.week>=1&&v.week<=23;
const through=(r,c)=>r.season<c.season||r.season===c.season&&r.week<=c.week;
const matches=(p,q)=>p.playerKey.toLowerCase()===q||p.playerKey.split(':').at(-1).toLowerCase()===q||p.name?.toLowerCase().includes(q);
const exact=(p,q)=>p.playerKey.toLowerCase()===q||p.playerKey.split(':').at(-1).toLowerCase()===q;
const sort=(a,b,q)=>Number(exact(b,q))-Number(exact(a,q))||(a.name??'').localeCompare(b.name??'')||a.sport.localeCompare(b.sport)||a.playerKey.localeCompare(b.playerKey);
const opts=(stats,role=null)=>stats.map(stat=>({stat,role}));
const base=(sport,playerKey,name,team,statOptions,extra={})=>({sport,playerKey,name,latestObservedTeam:team,verifiedCurrentRoster:false,researchEligibilityVerified:false,statOptions,...extra});
const latest=(a,key)=>{const last=a.at(-1),values=new Set(a.filter(x=>x.date===last.date).map(x=>x[key]));return values.size===1?last[key]:null;};
let nflRuntime;
function nflEngine(){
 if(!nflRuntime){
  const c=vm.createContext({});for(const n of ['deep-dive-v2','scenarios-v2','scenarios-identity-bridge','trait-match','combined-research-context'])vm.runInContext(fs.readFileSync(path.join(__dirname,n+'.js'),'utf8'),c,{filename:n+'.js'});
  nflRuntime=c.combinedResearchContext;
 }
 return nflRuntime;
}
function nflProfiles(profiles,cut){
 if(!Array.isArray(profiles))return null;
 const seen=new Set(),out=[],issues={noncanonicalOrDemoProfiles:0,missingOpponentRows:0};
 for(const p of profiles){
  if(p?.sport!=='NFL')return null;
  if(p.source!=='imported'||!/^id:00-\d{7}$/.test(p.playerKey)){issues.noncanonicalOrDemoProfiles++;continue;}
  if(!word(p.name)||!word(p.stat)||!Array.isArray(p.records))return null;
  const key=p.playerKey+'|'+p.stat;if(seen.has(key))return null;seen.add(key);
  const weeks=new Set(),records=[];
  for(const r of p.records){
   if(!r||!nflCut(r)||!Number.isFinite(r.value)||!word(r.team)||(r.opp!==null&&r.opp!==undefined&&typeof r.opp!=='string'))return null;
   if(!through(r,cut))continue;const k=r.season+':'+r.week;if(weeks.has(k))return null;weeks.add(k);if(!word(r.opp))issues.missingOpponentRows++;records.push({...r,opp:word(r.opp)?r.opp:'Opponent unavailable'});
  }
  records.sort((a,b)=>a.season-b.season||a.week-b.week);
  if(records.length){const last=records.at(-1);out.push({sport:p.sport,source:p.source,playerKey:p.playerKey,name:p.name,stat:p.stat,position:p.position,team:last.team,opp:last.opp,records});}
 }
 return {profiles:out,issues};
}
function rowSearch(sport,rows,asOf,engine){
 if(!Array.isArray(rows))return null;
 const groups=new Map(),dupes=new Set();
 for(const r of rows){
  if(!r||r.sport!==sport||!day(r.date)||!Object.hasOwn(engine.fields,r.role)||!Number.isSafeInteger(r.playerId)||r.playerId<=0||r.playerKey!==sport.toLowerCase()+':'+r.playerId||!word(r.name)||!word(r.team)||!word(r.gameId))return null;
  if(r.date>=asOf)continue;
  const key=r.role+'|'+r.playerKey+'|'+r.gameId;if(dupes.has(key))return null;dupes.add(key);
  const group=groups.get(r.playerKey)??[];group.push(r);groups.set(r.playerKey,group);
 }
 return [...groups].map(([key,a])=>{a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));return base(sport,key,latest(a,'name'),latest(a,'team'),[...new Set(a.map(r=>r.role))].sort().flatMap(role=>opts(engine.fields[role],role)),{latestAppearanceDate:a.at(-1).date,historicalAppearances:new Set(a.map(r=>r.gameId)).size});});
}
function profileSearch(sport,profiles){
 const groups=new Map();for(const p of profiles){const a=groups.get(p.playerKey)??[];a.push(p);groups.set(p.playerKey,a);}
 return [...groups].map(([key,a])=>{
  const names=new Set(a.map(p=>p.name)),teams=new Set(a.map(p=>p.team));
  const extra=sport==='NFL'?{latestObservedWeek:a.flatMap(p=>p.records).map(r=>({season:r.season,week:r.week})).sort((x,y)=>y.season-x.season||y.week-x.week)[0]??null}:{latestAppearanceDate:a.flatMap(p=>p.records).map(r=>r.date).sort().at(-1)??null};
  return base(sport,key,names.size===1?a[0].name:null,teams.size===1?a[0].team:null,opts(a.map(p=>p.stat).sort()),extra);
 });
}
function createWorkspace(data={}){
 if(!obj(data))data={};
 // Inputs are immutable snapshots for the life of this workspace. Reuse expensive
 // college indexes and the most recent historical cutoff per other sport.
 const cache=new Map();
 function available(sport,cut){
  if(sport==='NFL'&&!nflCut(cut.nflThrough))return fail(sport,'NFL_COMPLETED_WEEK_REQUIRED');
  if(sport!=='NFL'&&!day(cut.asOf))return fail(sport,'AS_OF_DATE_REQUIRED');
  const key=sport==='NFL'?cut.nflThrough.season+':'+cut.nflThrough.week:['NCAAB','NCAAF'].includes(sport)?'college':cut.asOf;
  const previous=cache.get(sport);if(previous?.key===key)return previous.value;
  const value=build(sport,cut);if(value.status!=='UNAVAILABLE')cache.set(sport,{key,value});return value;
 }
 function build(sport,cut){
  const src=data[sport];if(!obj(src))return fail(sport,'SOURCE_NOT_LOADED');
  if(sport==='NFL'){
   if(!nflCut(cut.nflThrough))return fail(sport,'NFL_COMPLETED_WEEK_REQUIRED');
   const h=nflProfiles(src.profiles,cut.nflThrough);return h===null?fail(sport,'HISTORY_INVALID'):{...h,players:profileSearch(sport,h.profiles)};
  }
  if(!day(cut.asOf))return fail(sport,'AS_OF_DATE_REQUIRED');
  if(sport==='NBA'){
   if(!Array.isArray(src.rows)||src.rows.some(r=>!r||!day(r.date)||(r.sport!==undefined&&r.sport!==sport)))return fail(sport,'HISTORY_INVALID');
   const h=nbaHistoryFoundation(src.rows.filter(r=>r.date<cut.asOf));
   return {profiles:h.profiles,players:profileSearch(sport,h.profiles),issues:h.issues};
  }
  if(sport==='MLB'||sport==='NHL'){
   const engine=sport==='MLB'?mlb:nhl,players=rowSearch(sport,src.rows,cut.asOf,engine);return players===null?fail(sport,'HISTORY_INVALID'):{players,rows:src.rows.filter(r=>r.date<cut.asOf),...(sport==='NHL'&&src.traitPeerArchive?{traitPeerArchive:src.traitPeerArchive}:{})};
  }
  if(sport==='NCAAB')return {college:ncaab.createWorkspace({rows:src.rows,teamEvidence:src.teamEvidence})};
  return {college:ncaaf.createWorkspace({rows:src.rows,games:src.games,sourceEvidence:src.sourceEvidence,defensiveRoleEvidence:src.defensiveRoleEvidence,schoolSnapEvidence:src.schoolSnapEvidence})};
 }
 function search(input={}){
  if(!obj(input)||!word(input.query)||input.query.trim().length>100||(input.sport!==undefined&&!SPORTS.includes(input.sport))||!Number.isInteger(input.limit??25)||(input.limit??25)<1||(input.limit??25)>100)return fail(input?.sport,'INVALID_SEARCH');
  const {query,sport,limit=25}=input,q=query.trim().toLowerCase(),coverage=[],players=[];let totalMatches=0;
  for(const s of sport?[sport]:SPORTS){
   try{
    const a=available(s,input);if(a.status==='UNAVAILABLE'){coverage.push({sport:s,status:a.status,reason:a.reason});continue;}
    if(a.college){
     const x=a.college.search({query,asOf:input.asOf,limit:100});if(x.status==='UNAVAILABLE'){coverage.push({sport:s,status:x.status,reason:x.reason});continue;}
     for(const p of x.players)players.push(base(s,p.playerKey,p.name,p.latestObservedTeam,opts(s==='NCAAF'?Object.keys(p.currentTeamStatCounts??{}).sort():Object.keys(NBA_STATS)),{latestAppearanceDate:p.latestAppearanceDate,historicalAppearances:p.historicalAppearances}));
     totalMatches+=x.totalMatches;coverage.push({sport:s,status:'SEARCHED_BOUNDED_HISTORY',totalMatches:x.totalMatches});
    }else{
     const found=a.players.filter(p=>matches(p,q));players.push(...found);totalMatches+=found.length;coverage.push({sport:s,status:'SEARCHED_BOUNDED_HISTORY',totalMatches:found.length,...(a.issues?{issues:a.issues}:{})});
    }
   }catch{coverage.push({sport:s,status:'UNAVAILABLE',reason:'HISTORY_INVALID'});}
  }
  return {status:coverage.every(x=>x.status==='UNAVAILABLE')?'UNAVAILABLE':'HISTORICAL_PLAYER_SEARCH',query:query.trim(),asOf:input.asOf??null,nflThrough:input.nflThrough??null,totalMatches,players:players.sort((a,b)=>sort(a,b,q)).slice(0,limit),coverage,...disabled};
 }
 function run(input={}){
  if(!obj(input))return fail(null,'INVALID_INPUT');
  const {sport,playerKey,stat,line,method='all',role=null,opponent=null,asOf}=input;
  if(!SPORTS.includes(sport)||!word(playerKey)||!word(stat)||!Number.isFinite(line)||(sport!=='NCAAF'&&line<0)||(method!=='all'&&!Object.hasOwn(METHODS,method))||(opponent!==null&&!word(opponent)))return fail(sport,'INVALID_SELECTION');
  if(!['MLB','NHL'].includes(sport)&&role!==null)return fail(sport,'ROLE_NOT_APPLICABLE');
  // Explicit per-sport input options. No silently ignored custom parameters.
  const extra={NFL:[],NBA:['customMinutes'],MLB:['customExposure','pitchingRole'],NHL:['customMinutes','goalieRole','gameDate','requestedVenue'],NCAAB:['customMinutes'],NCAAF:['customWorkload','manualContext']}[sport];
  const allowed=new Set(['sport','playerKey','stat','line','method','role','opponent','asOf','nflThrough',...extra]);
  if(Object.keys(input).some(k=>!allowed.has(k)))return fail(sport,'UNSUPPORTED_RESEARCH_OPTION');
  try{
   const a=available(sport,input);if(a.status==='UNAVAILABLE')return a;
   const custom=Object.fromEntries(extra.filter(k=>Object.hasOwn(input,k)).map(k=>[k,input[k]]));let source;
   if(a.college){
    if(!(sport==='NCAAB'?Object.keys(NBA_STATS):STATS).includes(stat))return fail(sport,'STAT_UNAVAILABLE');
    source=a.college.run({playerKey,stat,line,asOf,opponent,method:'all',...custom});
   }else{
    const p=a.players.find(p=>p.playerKey===playerKey);if(!p)return fail(sport,'PLAYER_HISTORY_UNAVAILABLE');
    if(!p.statOptions.some(o=>o.stat===stat&&o.role===role))return fail(sport,'STAT_OR_ROLE_UNAVAILABLE');
    if(sport==='NFL'){
     const profile=a.profiles.find(p=>p.playerKey===playerKey&&p.stat===stat);
     source=nflEngine()(profile,a.profiles,line,opponent,null,null,0);
    }else if(sport==='NBA'){
     const profile=a.profiles.find(p=>p.playerKey===playerKey&&p.stat===stat);
     source=nbaThreeStep(profile,line,{profiles:a.profiles,opponent,now:Date.parse(asOf),...custom});
    }else{
     const engine=sport==='MLB'?mlb:nhl;source=engine.run(a.rows,{playerKey,stat,line,asOf,role,opponent,...custom},sport==='NHL'?a.traitPeerArchive??null:undefined);
    }
   }
   if(source?.status==='UNAVAILABLE')return fail(sport,source.reason??'SOURCE_UNAVAILABLE');
   const report=adapt({sport,source});if(report.status==='UNAVAILABLE')return report;
   if(report.playerKey!==playerKey||report.stat!==(['MLB','NHL'].includes(sport)?role+':'+stat:stat)||report.line!==line||(sport!=='NFL'&&report.asOf!==asOf)||(opponent!==null&&report.opponent!==opponent))return fail(sport,'ENGINE_SELECTION_MISMATCH');
   const native=source.report??source,details=sport==='NFL'?{deepDive:native.deep,scenarios:native.scenarios,traitMatch:native.trait}:Object.fromEntries(Object.keys(METHODS).map(k=>[k,native[k]]));
   const output={sport,playerKey,stat,role,line,...(sport==='MLB'&&role==='PITCHER'?{pitchingRole:source.pitchingRole??null,upcomingRoleConfirmed:false}:sport==='NHL'&&role==='GOALIE'?{goalieRole:source.goalieRole??null,upcomingRoleConfirmed:false}:{}),opponent:report.opponent,asOf:report.asOf,nflThrough:sport==='NFL'?input.nflThrough:null,method,coverage:'BOUNDED_HISTORICAL_SOURCE_ONLY',marketLineVerified:false,calibrationVerified:false,...disabled};
   if(method==='all')return {...output,status:report.status,report,details};
   return {...output,status:report.methods[method].sourceStatus,detail:details[method],methodEvidence:report.methods[method],overallResearchGaps:report.missing};
  }catch{return fail(sport,'RESEARCH_EXECUTION_FAILED');}
 }
 return {search,run};
}
module.exports={createWorkspace};

