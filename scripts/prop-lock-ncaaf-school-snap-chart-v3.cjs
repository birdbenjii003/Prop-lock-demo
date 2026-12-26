'use strict';
// Small, isolated supplement: six missing Clemson games, with exact score/date/team checks.
// Raw inputs cached for future retries. No market, predictive, or production history changes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process');
const {sources,readSource,resolve,resolveSeason}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const TEAM='228',DIR='.ncaaf-snap-chart-input-v3';
const manifest=[
 ['401628444','2024-11-30','2024-11-30T17:00:00.000Z','228','2579',false,14,17],
 ['401673463','2024-12-07','2024-12-08T01:00:00.000Z','2567','228',true,34,31],
 ['401677176','2024-12-21','2024-12-21T21:00:00.000Z','251','228',false,24,38],
 ['401754591','2025-11-14','2025-11-15T00:30:00.000Z','97','228',false,20,19],
 ['401752790','2025-11-29','2025-11-29T17:00:00.000Z','2579','228',false,28,14],
 ['401778317','2025-12-27','2025-12-27T17:00:00.000Z','228','213',true,10,22]
];
const norm=x=>String(x).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const score=x=>typeof x==='string'&&/^\d+$/.test(x)?Number(x):Number.isSafeInteger(x)?x:null;
function verifyScore(raw,g,sc,os){
 const h=raw.header,c=h?.competitions?.[0],cs=c?.competitors;
 if(h?.id!==g.id||c?.id!==g.id||!Array.isArray(cs)||cs.length!==2||Date.parse(c.date)!==Date.parse(g.start)||c.status?.type?.name!=='STATUS_FINAL'||c.status.type.completed!==true)throw Error('GAME_HEADER_CONFLICT:'+g.id);
 const opp=g.home===TEAM?g.away:g.home;
 if(cs.filter(x=>x.homeAway==='home'&&x.team?.id===g.home).length!==1||cs.filter(x=>x.homeAway==='away'&&x.team?.id===g.away).length!==1||score(cs.find(x=>x.team.id===TEAM)?.score)!==sc||score(cs.find(x=>x.team.id===opp)?.score)!==os)throw Error('GAME_SCORE_OR_TEAM_CONFLICT:'+g.id);
}
function extension(raw,m,normalize){
 const [id,date,start,home,away,neutralSite,sc,os]=m,g={id,date,start,home,away,neutralSite,status:'FINAL'};
 verifyScore(raw,g,sc,os);
 const result=normalize(raw,g);
 if(result.status!=='NORMALIZED_OBSERVED_STATS'||new Set(result.rows.map(r=>r.team)).size!==2)throw Error('EXTENSION_NORMALIZATION_FAILED:'+id);
 return {g,raw,rows:result.rows};
}
function retrieve(url,file){
 if(fs.existsSync(file))return 0;
 const tmp=file+'.tmp';try{cp.execFileSync('curl',['--fail','--location','--max-time','35','--silent','--show-error',url,'-o',tmp],{stdio:'inherit'});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 return 1;
}
function diagnostic(observation,game,local,season,status){
 const n=norm(observation.name),last=norm(observation.name.trim().split(/\s+/).filter(x=>!/^(Jr\.?|Sr\.?|II|III|IV)$/i.test(x)).at(-1));
 const matches=season.filter(x=>x.names.has(n)||([...x.names].some(y=>y.endsWith(last))&&x.jerseys.has(observation.jersey)));
 const grouped=new Map();for(const x of matches){const q=grouped.get(x.id)??{id:x.id,names:new Set(),jerseys:new Set(),games:new Set(),normalizedGames:new Set(),localNotPlayed:false};for(const y of x.names)q.names.add(y);for(const y of x.jerseys)q.jerseys.add(y);q.games.add(x.gameId);if(x.normalized)q.normalizedGames.add(x.gameId);q.localNotPlayed||=x.gameId===game.id&&x.notPlayed;grouped.set(x.id,q);}
 return {gameId:game.id,date:game.date,name:observation.name,jersey:observation.jersey,snaps:observation.snaps,status,candidates:[...grouped.values()].map(q=>({id:q.id,names:[...q.names],jerseys:[...q.jerseys],games:q.games.size,normalizedGames:q.normalizedGames.size,localNotPlayed:q.localNotPlayed})),localJerseyMatches:local.filter(x=>x.team===TEAM&&x.jerseys.has(observation.jersey)).map(x=>({id:x.id,names:[...x.names],notPlayed:x.notPlayed}))};
}
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
function audit({archives,gameReader,extra,parsed,indexGame,previous,recovery=()=>null,expected={2024:367,2025:324}}){
 const output=[],summary=[],pending=[],old=new Map(previous.rows.map(r=>[key(r),r]));
 for(const src of sources){
  const input=parsed.find(x=>x.year===src.year);if(!input||input.schoolCrosscheckedRows!==expected[src.year])throw Error('SCHOOL_BASELINE_MISMATCH');
  const all=new Map(),season=[];
  for(const game of archives[src.year].games.filter(g=>[g.home,g.away].includes(TEAM)))all.set(game.id,gameReader(archives,game.id));
  for(const x of extra.filter(x=>x.g.date.startsWith(String(src.year)))){if(all.has(x.g.id))throw Error('EXTENSION_ALREADY_RETAINED');all.set(x.g.id,x);}
  for(const x of all.values()){const normalized=new Set(x.rows.filter(r=>r.team===TEAM).map(r=>r.playerId));season.push(...indexGame(x.g,x.raw).filter(r=>r.team===TEAM).map(r=>({...r,normalized:normalized.has(r.id)})));}
  const coverage=[],counts={};
  for(let i=0;i<src.games.length;i++){
   const [name,date,opp,sc,os]=src.games[i],target=src.year+'-'+date,observations=input.records.filter(r=>r.gameIndex===i);
   const found=[...all.values()].filter(x=>x.g.date===target&&[x.g.home,x.g.away].includes(opp));if(found.length!==1)throw Error('EXPECTED_ONE_GAME:'+target);
   const {g,raw,rows}=found[0];verifyScore(raw,g,sc,os);
   const local=indexGame(g,raw);let exact=0,shadow=0;
   for(const r of observations){
    let q=resolve(r,g,raw,rows,indexGame);
    if(q.playerKey)exact++;else{q=resolveSeason(r,g,local,season);if(!q.playerKey)q=recovery(r,g,local,season,q)??q;if(q.playerKey)shadow++;}
    counts[q.status]=(counts[q.status]??0)+1;
    if(!q.playerKey){pending.push(diagnostic(r,g,local,season,q.status));continue;}
    output.push({...q,gameId:g.id,date:g.date,team:TEAM,opponent:opp,source:src.url,sourceSha256:src.sha,name:r.name,jersey:r.jersey,position:r.position,publishedAfterSeason:true,officialStatRowAdded:false});
   }
   coverage.push({gameId:g.id,date:target,opponent:name,schoolRows:observations.length,exact,shadow,pending:observations.length-exact-shadow,extension:manifest.some(m=>m[0]===g.id)});
  }
  summary.push({year:src.year,sourcePositiveRows:input.sourcePositiveRows,schoolCrosscheckedRows:input.schoolCrosscheckedRows,gameCoverage:coverage,identityCounts:counts});
 }
 const current=new Map(output.map(r=>[key(r),r]));if(current.size!==output.length)throw Error('DUPLICATE_LINKED_ID');
 const missingPrior=previous.rows.filter(r=>!current.has(key(r))).map(r=>({gameId:r.gameId,name:r.name,playerKey:r.playerKey,oldStatus:r.status}));
 const bySchool=new Map(output.map(r=>[JSON.stringify([r.gameId,norm(r.name),r.jersey]),r.playerKey]));
 for(const r of previous.rows){const id=bySchool.get(JSON.stringify([r.gameId,norm(r.name),r.jersey]));if(id&&id!==r.playerKey)throw Error('PRIOR_ID_CHANGED');}
 // No previous exact observation may silently disappear or change its value.
 for(const r of previous.rows.filter(r=>r.status==='SCHOOL_CHART_SNAP_IDENTITY_LINKED'))if(current.get(key(r))?.individualDefensiveSnaps!==r.individualDefensiveSnaps)throw Error('PRIOR_EXACT_REGRESSION');
 if(output.length+pending.length!==Object.values(expected).reduce((a,b)=>a+b,0))throw Error('SOURCE_ROW_ACCOUNTING');
 return {report:{contract:'ncaaf-school-snap-chart-v3',schoolTeams:1,sourceGames:27,extensionGames:extra.length,linkedRows:output.filter(r=>r.status==='SCHOOL_CHART_SNAP_IDENTITY_LINKED').length,shadowRows:output.filter(r=>r.status==='SCHOOL_CHART_STABLE_SEASON_ID_SHADOW').length,pendingRows:pending.length,priorLinkRetained:output.filter(r=>old.has(key(r))).length,missingPrior,summary,independentlyVerifiedRows:0,canonicalSnapRows:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,paidRequests:0},rows:output,pending};
}
function run(){
 const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{normalize}=require('./ncaaf-stat-foundation.cjs');
 fs.mkdirSync(DIR,{recursive:true});let schoolRequests=0,espnRequests=0;
 const parsed=sources.map(src=>{const file=path.join(DIR,'school-'+src.year+'.pdf');schoolRequests+=retrieve(src.url,file);return readSource(file,src);});
 const extra=manifest.map(m=>{const file=path.join(DIR,'game-'+m[0]+'.json');espnRequests+=retrieve('https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event='+m[0],file);return extension(JSON.parse(fs.readFileSync(file)),m,normalize);});
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v2.json','utf8'));
 const result=audit({archives:loadAll(),gameReader:archiveGame,extra,parsed,indexGame,previous});
 result.report.schoolRequests=schoolRequests;result.report.espnRequests=espnRequests;
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v3.json',JSON.stringify(result));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V3',JSON.stringify(result.report));
 console.log('NCAAF_SCHOOL_SNAP_PENDING_V3',JSON.stringify(result.pending));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={manifest,verifyScore,extension,diagnostic,audit};
