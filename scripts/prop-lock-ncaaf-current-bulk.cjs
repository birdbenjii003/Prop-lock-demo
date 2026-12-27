'use strict';
// Verify source-native fields and join ESPN identities without manufacturing missing stats.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {category,STATS}=require('./ncaaf-stat-foundation.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const {createWorkspace}=require('./ncaaf-research-workspace.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const snake=x=>x.replace(/([a-z0-9])([A-Z])/g,'$1_$2').replaceAll('/','_').toLowerCase();
const own=(r,k)=>Object.hasOwn(r,k);
function field(r,k){const s=snake(k),v=r[k],w=r[s];if(v!==undefined&&w!==undefined&&v!==w)throw Error('COLUMN_ALIAS_CONFLICT:'+k);return v??w??null;}
const bool=x=>typeof x==='string'&&['true','1'].includes(x.toLowerCase())?true:typeof x==='string'&&['false','0'].includes(x.toLowerCase())?false:null;
const integer=(x,signed=false)=>typeof x==='string'&&(signed?/^-?\d+$/:/^\d+$/).test(x)&&Number.isSafeInteger(Number(x))&&Math.abs(Number(x))<=1500?Number(x):null;
const eastern=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const cats=new Set(['passing','rushing','receiving','fumbles','defensive','interceptions','kickReturns','puntReturns','kicking','punting']);
const teamKeys={'netPassingYards':'Team net passing yards','rushingYards':'Team rushing yards','totalYards':'Team total yards','rushingAttempts':'Team rushing attempts','turnovers':'Team turnovers','interceptions':'Team interceptions thrown','fumblesLost':'Team fumbles lost','firstDowns':'Team first downs'};
const rowKey=r=>r.playerKey+'|'+r.gameId;
const inc=(a,k)=>a[k]=(a[k]??0)+1;
function normalizeSeason(raw,year,now=Date.now()){
 const schedule=new Map(),allIds=new Set(),withheld={},categoryCounts={},statCounts={},groups=new Map(),teamRows=new Map(),dates=[],scheduleStatuses={};
 for(const r of raw.schedule){
  const gid=field(r,'game_id');assert.ok(id(gid)&&!allIds.has(gid),'SCHEDULE_KEY_CONFLICT');allIds.add(gid);
  assert.equal(Number(field(r,'season')),year);
  const status=field(r,'status_type_name')??field(r,'status'),completed=field(r,'status_type_completed');
  inc(scheduleStatuses,String(status));
  // Legacy CSV publishes explicit status rather than separate enum/completed.
  // Only exact final markers qualify; present completion Boolean must agree.
  if(!['STATUS_FINAL','FINAL','Final','final'].includes(status)||completed!==null&&bool(completed)!==true)continue;
  const home=field(r,'home_id'),away=field(r,'away_id'),start=Date.parse(field(r,'game_date')),hs=integer(field(r,'home_score')),as=integer(field(r,'away_score'));
  assert.ok(id(home)&&id(away)&&home!==away&&Number.isFinite(start)&&start<now&&hs!==null&&as!==null,'FINAL_GAME_FIELDS_INVALID:'+gid);
  const date=eastern.format(new Date(start));assert.ok(date.startsWith(String(year)+'-')||date.startsWith(String(year+1)+'-01-'),'SEASON_DATE_INVALID');
  schedule.set(gid,{id:gid,date,start:new Date(start).toISOString(),home,away,status:'FINAL',neutralSite:bool(field(r,'neutral_site')),scores:{[home]:hs,[away]:as}});dates.push(date);
 }
 console.log('NCAAF_BULK_SCHEDULE_STATUS',JSON.stringify({year,scheduleStatuses,completedGames:schedule.size}));
 assert.ok(schedule.size>=600,'COMPLETED_SCHEDULE_INSUFFICIENT:'+schedule.size);
 for(const r of raw.player){
  const gid=field(r,'game_id'),g=schedule.get(gid);if(!g){inc(withheld,'PLAYER_OUTSIDE_FINAL_SCHEDULE');continue;}
  const pid=field(r,'athlete_id'),team=field(r,'team_id'),name=field(r,'athlete_name'),cat=field(r,'category');
  if(!id(pid)||typeof name!=='string'||!name.trim()||!cats.has(cat)){inc(withheld,'UNVERIFIED_PLAYER_OR_CATEGORY');continue;}
  assert.ok([g.home,g.away].includes(team)&&Number(field(r,'season'))===year,'PLAYER_TEAM_OR_SEASON_CONFLICT:'+gid);
  const k=pid+'|'+gid,a=groups.get(k)??{g,pid,team,name,categories:new Map()};
  assert.ok(a.team===team&&a.name===name,'PLAYER_IDENTITY_CONFLICT:'+k);
  let entries=a.categories.get(cat)??[];entries.push(r);a.categories.set(cat,entries);groups.set(k,a);
 }
 const rows=[];
 for(const a of groups.values()){
  const {g,pid,team,name}=a,opp=team===g.home?g.away:g.home,stats={},categories=[];
  for(const [cat,rs] of a.categories){
   if(rs.length!==1){inc(withheld,'DUPLICATE_PLAYER_CATEGORY');continue;}
   const r=rs[0];if(bool(field(r,'didNotPlay'))===true){inc(withheld,'DID_NOT_PLAY');continue;}
   const s=category(cat,k=>field(r,k));
   if(!s){inc(withheld,'UNVERIFIED_CATEGORY_STATS');continue;}
   Object.assign(stats,s);categories.push(cat);inc(categoryCounts,cat);
  }
  if(!categories.length)continue;
  if(own(stats,'Rushing Yards')&&own(stats,'Receiving Yards'))stats['Rushing + Receiving Yards']=stats['Rushing Yards']+stats['Receiving Yards'];
  for(const k of Object.keys(stats))inc(statCounts,k);
  rows.push({sport:'NCAAF',provider:'ESPN',playerId:pid,playerKey:'ncaaf:espn:'+pid,name,gameId:g.id,date:g.date,start:g.start,team,opponent:opp,venueSide:team===g.home?'home':'away',neutralSite:g.neutralSite,finalMargin:g.scores[team]-g.scores[opp],completed:true,stats,categories,snaps:null,targets:null});
 }
 for(const r of raw.team){
  const gid=field(r,'game_id'),g=schedule.get(gid);if(!g){inc(withheld,'TEAM_OUTSIDE_FINAL_SCHEDULE');continue;}
  const team=field(r,'team_id'),side=field(r,'home_away');assert.ok([g.home,g.away].includes(team)&&Number(field(r,'season'))===year&&(side===null||side===(team===g.home?'home':'away')),'TEAM_BOX_IDENTITY_CONFLICT:'+gid);
  const k=gid+'|'+team;assert.ok(!teamRows.has(k),'DUPLICATE_TEAM_BOX:'+k);
  const x={};for(const [f,label] of Object.entries(teamKeys)){const v=integer(field(r,f),label.includes('yards'));if(v!==null)x[label]=v;}
  const ca=field(r,'completionAttempts'),m=typeof ca==='string'?ca.match(/^(\d+)[-/](\d+)$/):null;
  if(m&&Number(m[1])<=Number(m[2])&&Number(m[2])<=150){x['Team completions']=Number(m[1]);x['Team passing attempts']=Number(m[2]);}
  teamRows.set(k,x);
 }
 const byGame=new Map();for(const r of rows){const a=byGame.get(r.gameId)??new Set();a.add(r.team);byGame.set(r.gameId,a);}
 const games=[],sourceEvidence=new Map(),missing=[];
 for(const g of schedule.values()){
  if(byGame.get(g.id)?.size!==2){missing.push({gameId:g.id,reason:'PLAYER_BOX_TEAM_GAP'});continue;}
  const h=teamRows.get(g.id+'|'+g.home),a=teamRows.get(g.id+'|'+g.away);
  if(!h||!a||!Object.keys(h).length||!Object.keys(a).length){missing.push({gameId:g.id,reason:'TEAM_BOX_GAP'});continue;}
  const {scores,...meta}=g;games.push(meta);sourceEvidence.set(g.id,{gameId:g.id,date:g.date,home:g.home,away:g.away,teams:{[g.home]:h,[g.away]:a}});
 }
 const accepted=new Set(games.map(g=>g.id)),clean=rows.filter(r=>accepted.has(r.gameId));
 assert.equal(new Set(clean.map(rowKey)).size,clean.length);
 assert.ok(games.length>=.98*schedule.size,'BULK_GAME_COVERAGE_INSUFFICIENT:'+games.length+'/'+schedule.size);
 const last=games.map(g=>g.date).sort().at(-1);const report={year,completedScheduleGames:schedule.size,acceptedGames:games.length,missingGames:missing.length,missingExamples:missing.slice(0,10),rows:clean.length,teams:new Set(clean.map(r=>r.team)).size,players:new Set(clean.map(r=>r.playerKey)).size,lastDate:last,withheld,categoryCounts,statCounts};
 assert.ok(STATS.every(k=>(statCounts[k]??0)>0),'MISSING_STAT_CATEGORY');
 return {rows:clean,games,sourceEvidence,report};
}
function overlap(bulk,retained){
 const index=new Map(bulk.rows.map(r=>[rowKey(r),r])),gameMap=new Map(bulk.games.map(g=>[g.id,g])),counts={oldGames:retained.games.length,matchedGames:0,oldRows:retained.rows.length,matchedRows:0,identityConflicts:0,missingRows:0,matchedStats:0,missingStats:0,valueConflicts:0,teamCompared:0,teamConflicts:0,examples:[]};
 for(const g of retained.games){const b=gameMap.get(g.id);if(!b)continue;counts.matchedGames++;if(['home','away','date','start'].some(k=>g[k]!==b[k])){counts.identityConflicts++;continue;}
  const raw=JSON.parse(fs.readFileSync('.ncaaf-source-cache/game-'+g.id+'.json','utf8')),old=sourceTeamStats(raw,g),next=bulk.sourceEvidence.get(g.id);
  if(old&&next)for(const t of [g.home,g.away])for(const [k,v] of Object.entries(old.teams[t]))if(own(next.teams[t],k)){counts.teamCompared++;if(next.teams[t][k]!==v)counts.teamConflicts++;}
 }
 for(const r of retained.rows){const b=index.get(rowKey(r));if(!b){counts.missingRows++;continue;}counts.matchedRows++;
  if(['team','opponent','date','start'].some(k=>r[k]!==b[k])){counts.identityConflicts++;continue;}
  for(const [k,v] of Object.entries(r.stats)){if(!own(b.stats,k)){counts.missingStats++;continue;}if(v===b.stats[k])counts.matchedStats++;else{counts.valueConflicts++;if(counts.examples.length<10)counts.examples.push({gameId:r.gameId,playerKey:r.playerKey,stat:k,old:v,bulk:b.stats[k]});}}
 }
 return counts;
}
function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const raw=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));assert.equal(raw.source,'SPORTSDATAVERSE_ESPN_CFB_PRIVATE');assert.equal(Object.keys(raw.assets).length,6);assert.equal(raw.requests,9);
 const previous=normalizeSeason(raw.seasons['2025'],2025),current=normalizeSeason(raw.seasons['2026'],2026);
 console.log('NCAAF_BULK_COVERAGE',JSON.stringify({previous:previous.report,current:current.report}));
 const retained=loadNormalized({dir:'.ncaaf-source-cache',dates:ALL});assert.equal(retained.games.length,689);
 const q=overlap(previous,retained);console.log('NCAAF_BULK_OVERLAP',JSON.stringify(q));
 assert.equal(q.identityConflicts,0);assert.ok(q.matchedGames>=.98*q.oldGames&&q.matchedRows>=.98*q.oldRows);
 assert.ok(q.valueConflicts<=.005*(q.matchedStats+q.valueConflicts)&&q.missingStats<=.02*(q.matchedStats+q.missingStats));
 assert.ok(q.teamCompared>0&&q.teamConflicts<=.005*q.teamCompared);
 const asOf=new Date().toISOString().slice(0,10);
 assert.ok((Date.parse(asOf)-Date.parse(current.report.lastDate))/86400000<=10,'BULK_SOURCE_STALE');
 const w=createWorkspace(current),results=[];
 for(const stat of ['Passing Yards','Rushing Yards','Receiving Yards','Total Tackles','Field Goals Made']){
  const counts=new Map();for(const r of current.rows)if(r.date<asOf&&own(r.stats,stat)){const a=counts.get(r.playerKey)??[];a.push(r);counts.set(r.playerKey,a);}
  let accepted;for(const a of [...counts.values()].sort((x,y)=>y.length-x.length).slice(0,10)){
   const last=a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId)).at(-1),req={playerKey:last.playerKey,stat,line:1.5,asOf,opponent:last.opponent},r=w.run(req);
   if(!r.report)continue;assert.equal(r.projection_enabled,false);assert.equal(r.calibrationVerified,false);
   for(const method of ['deepDive','scenarios','traitMatch'])assert.deepEqual(w.run({...req,method}).detail,r.report[method]);
   results.push({stat,playerKey:last.playerKey,depth:a.length});accepted=true;break;
  }assert.ok(accepted,'NO_CURRENT_RESEARCH:'+stat);
 }
 const snapshot={schemaVersion:1,source:raw.source,attribution:raw.attribution,assets:raw.assets,rows:current.rows,games:current.games,sourceEvidence:[...current.sourceEvidence],coverage:current.report,overlap:q};
 const text=JSON.stringify(snapshot);fs.writeFileSync(process.argv[3],text);
 console.log('NCAAF_BULK_CURRENT_RESEARCH_PASS',JSON.stringify({current:current.report,overlap:q,results,methods:15,sourceRequests:raw.requests,paidRequests:0,normalizedSha256:crypto.createHash('sha256').update(text).digest('hex'),productionEnabled:false,calibrationVerified:false}));
}
if(require.main===module)try{main();}catch(e){console.error(e.stack);process.exitCode=1;}
module.exports={normalizeSeason,overlap};
