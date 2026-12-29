'use strict';
// Offline, bounded acceptance of the unified workspace using retained source evidence.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const {SPORTS,METHODS}=require('./research-evidence-gateway.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const mlb=require('./mlb-research.cjs'),nhl=require('./nhl-research.cjs');
const nextDay=date=>new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
const noFetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
const unavailable=reason=>({reason});
function nflArchive(file='data/nfl_history_2023_2025.csv',current=false){
 if(!fs.existsSync(file))return unavailable('NFL_ARCHIVE_NOT_RETAINED');
 // Reuse the actual browser importer; no duplicate parser or invented player profiles.
 const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('function parseCsv(raw)'),end=html.indexOf('function setMode(v)',start);
 assert.ok(start>=0&&end>start,'NFL importer boundaries changed');
 const c=vm.createContext({});vm.runInContext(html.slice(start,end),c,{filename:'index.html:historical-import'});
 const verified=current?require('./nfl-current-retained-loader.cjs'):null;
 const {imported}=c.convertCsvToProps(verified?verified.verifyCurrentCsv(file):fs.readFileSync(file,'utf8'));
 assert.ok(imported.length>0);
 const profiles=JSON.parse(JSON.stringify(imported)),latest=profiles.flatMap(p=>p.records).sort((a,b)=>b.season-a.season||b.week-a.week)[0];
 const sourceCounts={profiles:profiles.length,rawPlayerWeeks:new Set(profiles.flatMap(p=>p.records.map(r=>p.playerKey+'|'+r.season+'|'+r.week))).size};
 if(verified){
  const {pin}=verified;assert.equal(profiles.length,pin.profiles);assert.equal(latest.season,2026);assert.equal(latest.week,pin.current.latestCompleteWeek);
  return {data:{profiles},cut:{nflThrough:{season:latest.season,week:latest.week}},source:'NFLVERSE_CURRENT_PRIVATE_RETAINED',sourceCounts:{...sourceCounts,sourceTier:'PINNED_CURRENT_HISTORICAL',combinedRawRows:pin.combinedRawRows,currentRows:pin.current.rows,currentGames:pin.current.games,currentTeams:pin.current.teams,currentLastDate:pin.current.lastDate,attribution:pin.attribution,individualSnapsVerified:false}};
 }
 return {data:{profiles},cut:{nflThrough:{season:latest.season,week:latest.week}},source:'REPOSITORY_NFLVERSE_ARCHIVE',sourceCounts:{...sourceCounts,sourceTier:'HISTORICAL_2023_2025_ONLY',currentArchiveReason:'NFL_CURRENT_PRIVATE_ARCHIVE_NOT_PROVIDED'}};
}
async function loadNhlOpening(){
  const dir='.nhl-cache';if(!fs.existsSync(dir))return unavailable('NHL_CACHE_NOT_RESTORED');
  const names=fs.readdirSync(dir),schedules=names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n));
  if(!schedules.length)return unavailable('NHL_SCHEDULES_NOT_RETAINED');
  const read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8')),h=require('./nhl-history-cache.cjs');
  const all=h.mergeSchedules(schedules.map(read)),games=all.filter(g=>names.includes('game-'+g.gameId+'.json')).slice(0,384);
  if(!games.length)return unavailable('NHL_BOX_SCORES_NOT_RETAINED');
  const cache=new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')]));
  const x=await h.collectBatch(games,cache,noFetch,0,true);assert.equal(x.requests,0);assert.equal(x.failures.length,0);assert.equal(x.completed.length+x.partial.length,games.length);
  const peerArchive=require('./nhl-trait-peer-archive.cjs').loadPeerArchive();
  return {data:{rows:x.rows,traitPeerArchive:peerArchive},source:'RETAINED_NHL_SCHEDULE_AND_BOX_SCORES',sourceCounts:{sourceTier:'OPENING_ONLY',currentArchiveReason:'NHL_CURRENT_ARCHIVE_NOT_RESTORED',games:games.length,completeGames:x.completed.length,partialGames:x.partial.length,withheld:x.withheld.length,scheduleFiles:schedules.length,traitPeerSource:peerArchive.status,traitPeerRows:peerArchive.rows?.length??0,traitPeerGames:peerArchive.games??0,traitPeerReason:peerArchive.reason??null}};
}
async function load(sport,{approvedNBA=false}={}){
 if(sport==='NFL'){
  const file=process.env.NFL_PRIVATE_RETAINED_FILE;
  if(process.env.NFL_REQUIRE_CURRENT_RETAINED==='1'||file){
   if(!file)return unavailable('NFL_CURRENT_PRIVATE_ARCHIVE_NOT_PROVIDED');
   return nflArchive(file,true);
  }
  return nflArchive();
 }
 if(sport==='NBA'){
  const privateFile=process.env.NBA_PRIVATE_RETAINED_FILE;
  if(approvedNBA&&!privateFile)return unavailable('NBA_APPROVED_PRIVATE_ARCHIVE_REQUIRED');
  if(privateFile){
   if(!fs.existsSync(privateFile))return unavailable('NBA_PRIVATE_ARCHIVE_NOT_FOUND');
   const st=fs.statSync(privateFile);assert.ok(st.isFile()&&st.size<50000000,'Private NBA archive size invalid');
   const bytes=fs.readFileSync(privateFile);if(approvedNBA){const pin=process.env.PROP_LOCK_BASKETBALL_BASELINE==='2026-12-29' ? require('../data/nba/current-private-20261229-candidate.json') : require('../data/nba/current-private-20261228-pin.json');if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!==pin.normalizedSha256)return unavailable('NBA_APPROVED_ARCHIVE_DIGEST_MISMATCH');}
   const d=JSON.parse(bytes.toString('utf8'));
   assert.equal(d.schemaVersion,1);assert.equal(d.source,'SPORTSDATAVERSE_ESPN_NBA_PRIVATE');
   assert.ok(d.attribution.includes('CC BY 4.0')&&d.policy.includes('upstream provider terms'));
   assert.deepEqual(d.coverage.map(c=>c.season),[2026,2027]);
   assert.ok(d.coverage.every(c=>c.teams===30&&c.gamesWithRows>=.98*c.completedScheduleGames));
   assert.equal(d.coverage[0].completedScheduleGames,1230);
   assert.ok(d.coverage[1].completedScheduleGames>=300);
   assert.equal(d.rows.length,d.coverage.reduce((n,c)=>n+c.rows,0));
   assert.equal(new Set(d.rows.map(r=>r.team)).size,30);
   for(const season of [2026,2027])for(const kind of ['box','schedule'])assert.match(d.assets[String(season)][kind].sha256,/^[0-9a-f]{64}$/);
   const f=require('./nba-history-foundation').nbaHistoryFoundation(d.rows);
   assert.deepEqual(f.issues,{invalid:0,duplicate:0,nonparticipation:0});assert.equal(f.acceptedGames,d.rows.length);
   return {data:{rows:d.rows},source:d.source,sourceCounts:{coverage:d.coverage,attribution:d.attribution,policy:d.policy}};
  }
  const file=process.env.NBA_RETAINED_FILE||'nba-audit/normalized.json';
  if(!fs.existsSync(file))return unavailable('NORMALIZED_NBA_SOURCE_NOT_RETAINED_IN_RUNNER');
  const rows=JSON.parse(fs.readFileSync(file,'utf8'));return {data:{rows},source:'RETAINED_NORMALIZED_NBA_ROWS'};
 }
 if(sport==='MLB'){
  const licensed=process.env.MLB_RETROSHEET_FILE||'.mlb-retrosheet/2026.json';
  if(fs.existsSync(licensed)){
   const st=fs.statSync(licensed);assert.ok(st.isFile()&&st.size<100000000,'Retained season archive size invalid');
   const d=JSON.parse(fs.readFileSync(licensed,'utf8'));assert.equal(d.schemaVersion,1);assert.equal(d.source,'RETROSHEET_2026_CHADWICK_REGISTER');assert.equal(d.season,2026);
   assert.ok(Array.isArray(d.rows)&&d.rows.length===d.coverage?.rows&&d.coverage.teams===30&&d.coverage.gamesWithRows>=2300&&d.attribution?.some(x=>x.includes('copyrighted by Retrosheet')));
   assert.equal(new Set(d.rows.map(r=>r.team)).size,30);assert.equal(new Set(d.rows.map(r=>r.gameId)).size,d.coverage.gamesWithRows);
   return {data:{rows:d.rows},source:d.source,sourceCounts:{...d.coverage,attribution:d.attribution}};
  }
  const file=process.env.MLB_RETAINED_FILE||'.mlb-cache/history.json';
  if(!fs.existsSync(file))return unavailable('MLB_CACHE_NOT_RESTORED');
  const cache=require('./mlb-history-cache.cjs').readCache(file),games=[...cache.values()].map(x=>x.game);
  if(!games.length)return unavailable('MLB_CACHE_EMPTY');
  const x=await require('./mlb-coverage-collector.cjs').collect(games,{cache,limit:0,load:noFetch});
  assert.equal(x.requests,0);assert.equal(x.missing.length,0,'MLB retained game failed replay');assert.equal(x.failures.length,0);
  return {data:{rows:x.rows},source:'RETAINED_MLB_BOX_SCORES',sourceCounts:{games:x.completed.length,withheld:x.withheld.length,independentScheduleRecheck:false}};
 }
 if(sport==='NHL'){
  if(process.env.PROP_LOCK_APPROVED_CANDIDATE_DIR)return require('./prop-lock-runtime-promotion.cjs').loadApproved(sport,process.env.PROP_LOCK_APPROVED_CANDIDATE_DIR);
  const {loadCurrent,DEFAULT_FILE}=require('./nhl-current-retained-loader.cjs');
  const file=process.env.NHL_CURRENT_RETAINED_FILE||DEFAULT_FILE;
  // Missing optional archive retains a clearly labeled opening-only fallback.
  // Explicitly requested or corrupt current archives never downgrade silently.
  if(process.env.NHL_REQUIRE_CURRENT_RETAINED==='1'||process.env.NHL_CURRENT_RETAINED_FILE||fs.existsSync(file))return loadCurrent(file);
  return loadNhlOpening();
 }
 if(sport==='NCAAB'){
  if(process.env.PROP_LOCK_APPROVED_CANDIDATE_DIR)return require('./prop-lock-runtime-promotion.cjs').loadApproved(sport,process.env.PROP_LOCK_APPROVED_CANDIDATE_DIR);
  const file=process.env.NCAAB_PRIVATE_RETAINED_FILE;
  if(process.env.NCAAB_REQUIRE_CURRENT_RETAINED==='1'||file){
   if(!file)return unavailable('NCAAB_CURRENT_PRIVATE_ARCHIVE_NOT_PROVIDED');
   const recovered=process.env.NCAAB_GAP_RECOVERY_FILE,schedule=process.env.NCAAB_GAP_SCHEDULE_FILE;
   if(!recovered||!schedule)return unavailable('NCAAB_SCHOOL_RECOVERY_NOT_PROVIDED');
   return require('./ncaab-current-private-retained.cjs').loadCurrent(file,recovered,schedule);
  }
  if(!fs.existsSync('.ncaab-cache')&&!fs.existsSync('.ncaab-current-cache'))return unavailable('NCAAB_CACHES_NOT_RESTORED');
  const snapshots=[];
  if(fs.existsSync('.ncaab-cache')){
   const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),p=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(p.report.requests,0);assert.equal(p.report.status,'BOUNDED_HISTORY_READY');snapshots.push({data:{rows:p.rows,teamEvidence:p.teamEvidence},source:'RETAINED_NCAAB_PRIOR',sourceCounts:{games:p.report.completed}});
  }
  if(fs.existsSync('.ncaab-current-cache')){
   const c=require('./ncaab-current-cache-research.cjs').loadCache({season:2027});snapshots.push({data:{rows:c.rows,teamEvidence:c.teamEvidence},source:'RETAINED_NCAAB_CURRENT',sourceCounts:{games:c.games.length}});
  }
  return snapshots;
 }
 if(sport==='NCAAF'){
  // Prefer the verified two-season archive. A requested or partially restored
  // full archive must fail closed rather than silently downgrade to 2025.
  const currentFile=process.env.NCAAF_PRIVATE_CURRENT_FILE,requireCurrent=process.env.NCAAF_REQUIRE_CURRENT_RETAINED==='1'||!!currentFile;
  if(requireCurrent&&!currentFile)return unavailable('NCAAF_CURRENT_PRIVATE_ARCHIVE_NOT_PROVIDED');
  if(requireCurrent||process.env.NCAAF_REQUIRE_FULL_RETAINED==='1'||fs.existsSync('.ncaaf-history-2024')){
   const c=require('./ncaaf-usage-archive.cjs').loadResearchArchive();
   assert.equal(c.games.length,1328);assert.equal(c.rows.length,89043);
   assert.equal(c.defensiveRoleEvidence.status,'VERIFIED_CACHED_SCHOOL_ROLES');
   assert.equal(c.defensiveRoleEvidence.roles.size,4541);
   assert.equal(c.schoolSnapEvidence.status,'SCHOOL_ARCHIVE_AVAILABLE');
   assert.deepEqual(c.schoolSnapEvidence.coverage,{direct:512,shadow:201,rows:713,games:27});
   const sourceCounts={games:c.games.length,sourceTeamGames:c.sourceEvidence.size,defensiveRoleRows:c.defensiveRoleEvidence.roles.size,schoolCoverage:c.schoolSnapEvidence.coverage,schoolPublishedComparison:c.schoolSnapEvidence.publishedComparisonCoverage};
   if(requireCurrent){
    const {loadCurrent,mergeCurrent}=require('./prop-lock-ncaaf-current-retained.cjs');
    const current=loadCurrent(currentFile),merged=mergeCurrent(c,current);
    assert.equal(merged.rows.length,154200);assert.equal(merged.games.length,2276);
    return {data:merged,source:'RETAINED_NCAAF_THREE_SEASON_PRIVATE_RESEARCH_ARCHIVE',sourceCounts:{...sourceCounts,games:merged.games.length,sourceTeamGames:merged.sourceEvidence.size,historicalGames:c.games.length,currentGames:current.games.length,currentRows:current.rows.length,sourceTier:'CURRENT_PRIVATE_ARCHIVE'}};
   }
   return {data:c,source:'RETAINED_NCAAF_TWO_SEASON_RESEARCH_ARCHIVE',sourceCounts:{...sourceCounts,sourceTier:'HISTORICAL_2024_2025_ONLY',currentArchiveReason:'NCAAF_CURRENT_PRIVATE_ARCHIVE_NOT_PROVIDED'}};
  }
  if(!fs.existsSync('.ncaaf-source-cache'))return unavailable('NCAAF_CACHE_NOT_RESTORED');
  const c=require('./ncaaf-history-expansion.cjs').loadNormalized(),sourceEvidence=require('./ncaaf-trait-match-audit.cjs').loadSource(c);
  return {data:{rows:c.rows,games:c.games,sourceEvidence},source:'RETAINED_NCAAF_FINAL_SUMMARIES',sourceCounts:{games:c.games.length,sourceTeamGames:sourceEvidence.size}};
 }
 throw Error('Unsupported sport');
}
function categories(sport){
 if(sport==='MLB'||sport==='NHL')return Object.entries((sport==='MLB'?mlb:nhl).fields).flatMap(([role,stats])=>stats.map(stat=>({role,stat})));
 if(sport==='NCAAF')return STATS.map(stat=>({stat}));
 if(sport==='NBA'||sport==='NCAAB')return Object.keys(NBA_STATS).map(stat=>({stat}));
 return [];
}
function choose(sport,data){
 if(sport==='NFL'){
  const candidates=data.profiles.filter(p=>/^id:00-\d{7}$/.test(p.playerKey)&&p.records.length>0);
  return [...new Set(candidates.map(p=>p.stat))].sort().flatMap(stat=>{
   const list=candidates.filter(p=>p.stat===stat).sort((a,b)=>b.records.length-a.records.length||a.playerKey.localeCompare(b.playerKey));
   return [list[0],list.at(-1)].filter((p,i,a)=>i===0||p.playerKey!==a[0].playerKey).map(p=>({playerKey:p.playerKey,stat,line:Math.max(.5,Math.floor(p.records.reduce((s,r)=>s+r.value,0)/p.records.length)+.5),opponent:p.records.at(-1).opp||null,depth:p.records.length}));
  });
 }
 const rows=data.rows,groups=new Map();
 for(const r of rows){const playerKey=sport==='NBA'?'nba:'+r.playerId:r.playerKey,k=playerKey+'|'+(r.role??'');const a=groups.get(k)??[];a.push(r);groups.set(k,a);}
 const byPlayer=[...groups.values()].map(a=>a.sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId))));
 const result=[];
 for(const {role,stat} of categories(sport)){
  const read=sport==='NBA'||sport==='NCAAB'?NBA_STATS[stat]:sport==='MLB'&&stat==='hitsRunsRbi'?r=>r.stats.hits+r.stats.runs+r.stats.rbi:r=>r.stats?.[stat];
  const pool=byPlayer.filter(a=>!role||a.at(-1).role===role).map(a=>({a,values:a.map(read).filter(Number.isFinite)})).filter(x=>x.values.length).sort((a,b)=>b.values.length-a.values.length||String(a.a[0].playerKey??a.a[0].playerId).localeCompare(String(b.a[0].playerKey??b.a[0].playerId)));
  if(!pool.length)continue;
  for(const x of [pool[0],pool.at(-1)].filter((x,i,a)=>i===0||x!==a[0])){
   const r=x.a.at(-1),rawLine=Math.floor(x.values.reduce((s,v)=>s+v,0)/x.values.length)+.5,line=sport==='NCAAF'?rawLine:Math.max(.5,rawLine);
   const selection={playerKey:sport==='NBA'?'nba:'+r.playerId:r.playerKey,stat,line,opponent:r.opponent??r.opp??null,depth:x.values.length};
   if(role)selection.role=role;
   if(sport==='NHL'&&role==='GOALIE'&&['STARTER','RELIEVER'].includes(r.goalieRole))selection.goalieRole=r.goalieRole;
   if(sport==='MLB'&&role==='PITCHER'&&['STARTER','RELIEVER'].includes(r.pitchingRole))selection.pitchingRole=r.pitchingRole;
   // Last teammate can occur as an earlier opponent for transfers; latest row is the selection context.
   result.push(selection);
  }
 }
 return result;
}
function audit(sport,snapshot){
 const {data,source,sourceCounts={}}=snapshot,cut=snapshot.cut??{asOf:nextDay(data.rows.map(r=>r.date).sort().at(-1))};
 const workspace=createWorkspace({[sport]:data}),cases=choose(sport,data),results={sport,source,...sourceCounts,cut,rows:data.rows?.length??null,cases:cases.length,searches:0,combinedReports:0,individualReports:0,historicalReady:0,conditionalReady:0,traitReferencesReady:0,statCategories:[],unavailable:{},failures:[],requests:0,predictionsEnabled:false,calibrationPerformed:false};
 const passed=new Set(),parity=new Set();
 for(const {depth,...selection} of cases){
  const key=(selection.role??'')+'|'+selection.stat,req={sport,...cut,...selection};
  const q=workspace.search({query:selection.playerKey,sport,...cut});
  if(!q.players?.some(p=>p.playerKey===selection.playerKey)){results.failures.push({stat:key,stage:'SEARCH',reason:q.coverage?.[0]?.reason??q.status,depth});continue;}
  results.searches++;
  const x=workspace.run(req);
  if(x.status==='UNAVAILABLE'){results.unavailable[x.reason]=(results.unavailable[x.reason]??0)+1;results.failures.push({stat:key,stage:'RUN',reason:x.reason,depth});continue;}
  try{
   assert.equal(x.report.playerKey,selection.playerKey);assert.equal(x.report.line,selection.line);assert.equal(x.projection_enabled,false);assert.equal(x.report.combinedScore,null);assert.equal(x.report.overProbability,null);assert.equal(x.calibrationVerified,false);assert.equal(x.marketLineVerified,false);
   for(const r of x.report.references)assert.equal(r.relation,r.value>x.line?'ABOVE':r.value<x.line?'BELOW':'EQUAL');
   results.combinedReports++;passed.add(key);results.historicalReady+=Number(x.report.historicalReferences.length>0);results.conditionalReady+=Number(x.report.conditionalReferences.length>0);results.traitReferencesReady+=Number(x.report.methods.traitMatch.references.length>0);
   if(!parity.has(key)){
    for(const method of Object.keys(METHODS)){const one=workspace.run({...req,method});assert.deepEqual(one.detail,x.details[method]);assert.deepEqual(one.methodEvidence,x.report.methods[method]);results.individualReports++;}
    parity.add(key);
   }
  }catch(e){results.failures.push({stat:key,stage:'PARITY_OR_GUARD',reason:e.code??'ASSERTION',depth});}
 }
 results.statCategories=[...passed].sort();results.status=cases.length&&results.historicalReady>0&&results.failures.length===0?'RETAINED_BOUNDED_INTEGRATION_PASS':'RETAINED_INTEGRATION_NEEDS_REVIEW';
 return results;
}
async function main(){
 const sport=process.argv[2];assert.ok(SPORTS.includes(sport));
 // Fail any accidental sports-provider request in this offline process.
 globalThis.fetch=noFetch;
 const loaded=await load(sport);
 if(loaded.reason){console.log('MULTISPORT_RETAINED_AUDIT',JSON.stringify({sport,status:'SOURCE_UNAVAILABLE',reason:loaded.reason,requests:0,predictionsEnabled:false}));return;}
 const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
 const session=await openRetainedBrain({sports:[sport]},{loader:async()=>loaded});
 const scope=session.coverage[0];
 if(session.status==='HISTORICAL_SESSION_OPEN'){
  const selected=(Array.isArray(loaded)?loaded:[loaded]).find(x=>x.source===scope.source);
  const candidates=choose(sport,selected.data);
  let verified=0;
  for(const {depth,...selection} of candidates){
   const {playerKey,stat,line,role,opponent}=selection;
   // Select only the public common inputs; native goalie/pitcher role
   // customization remains available in direct historical research.
   const request={sport,playerKey,stat,line,opponent,...(role?{role}:{})};
   const search=session.search({sport,query:playerKey});
   if(!search.players?.some(p=>p.playerKey===playerKey))continue;
   const report=session.research(request);
   if(report.status==='UNAVAILABLE'||!report.report.historicalReferences.length)continue;
   for(const method of Object.keys(METHODS))assert.deepEqual(session.method({...request,method}).detail,report.details[method]);
   assert.equal(report.projection_enabled,false);verified++;if(verified>=3)break;
  }
  assert.ok(verified>0,'No retained Brain session research passed');
  console.log('RETAINED_BRAIN_SESSION_PASS',JSON.stringify({sport,scope,verified,requests:0,predictionsEnabled:false}));
 }else console.log('RETAINED_BRAIN_SESSION_UNAVAILABLE',JSON.stringify({sport,scope}));
 for(const snapshot of Array.isArray(loaded)?loaded:[loaded]){
  const report=audit(sport,snapshot);console.log('MULTISPORT_RETAINED_AUDIT',JSON.stringify(report));
  if(report.status!=='RETAINED_BOUNDED_INTEGRATION_PASS')process.exitCode=1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={choose,audit,load,loadNhlOpening,categories};

