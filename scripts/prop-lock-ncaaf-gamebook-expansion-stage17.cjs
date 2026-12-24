'use strict';
const fs=require('node:fs'),path=require('node:path');
const {loadArchives,matchSample,candidates,histories}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {validateBatch,combine}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
function withExtension(archives){
 const dir='.ncaaf-rivalry-2025',extra=loadNormalized({dir,dates:['2025-11-28']});
 assertFiles(dir,extra);validateSeason(extra,2025);
 if(extra.games.length!==1||extra.games[0].id!=='401752786'||archives[2025].games.some(g=>g.id===extra.games[0].id))throw Error('STAGE8_EXTENSION_REQUIRED');
 const a={...archives,2025:{...archives[2025],games:[...archives[2025].games,...extra.games],rows:[...archives[2025].rows,...extra.rows]}};
 validateSeason(a[2025],2025);return a;
}
const manifest=require('./prop-lock-ncaaf-gamebook-expansion-stage17.json');
function cumulativeBatch(prior,archives){
 const r=prior?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v15'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.ownTeamRecoveryVerified!==true||r.failures?.length!==0||prior.reports?.length!==85||prior.candidateRows?.length!==3501)throw Error('PRIOR_STAGE15_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:prior.reports},candidateRows:prior.candidateRows};
 validateBatch(batch,withExtension(archives));return batch;
}
function validateManifest(items){
 if(items.length!==17||new Set(items.map(s=>s.url)).size!==17||new Set(items.map(s=>s.gameId)).size!==17||items.filter(s=>s.date.startsWith('2024')).length!==7||items.filter(s=>s.date.startsWith('2025')).length!==10)throw Error('MANIFEST_SCOPE');
 for(const s of items){const u=new URL(s.url);if(u.protocol!=='https:'||!['utsports.com','rolltide.com','soonersports.com','floridagators.com','static.lsusports.net'].includes(u.hostname)||u.username||u.password||u.port||u.search||u.hash||!(/^(\/documents\/download\/\d{4}\/\d{1,2}\/\d{1,2}\/[^/?#]+\.pdf|\/assets\/docs\/fb\/(24|25)stats\/ls\d{2}\.pdf)$/i.test(u.pathname)))throw Error('NON_SCHOOL_URL');if(!manifest.some(m=>JSON.stringify(m)===JSON.stringify(s)))throw Error('UNAPPROVED_MANIFEST_ENTRY');}
}
function plan(archives,prior,items=manifest){
 validateManifest(items);const eligible=[],withheld=[];
 for(const s of items){const m=matchSample(s,archives[Number(s.date.slice(0,4))]);if(!m){withheld.push({date:s.date,reason:'GAME_NOT_RETAINED'});continue;}
 if(m.g.id!==s.gameId)throw Error('MANIFEST_GAME_ID_CONFLICT');
 if(prior.report.reports.some(r=>r.gameId===m.g.id))throw Error('OVERLAPPING_STAGE_GAMES');
 eligible.push({...s,gameId:m.g.id});}
 if(new Set(eligible.map(x=>x.gameId)).size!==eligible.length)throw Error('DUPLICATE_GAME');
 return {eligible,withheld};
}
function run(archives,prior,input,p){
 if(!Array.isArray(input)||input.length!==p.eligible.length||new Set(input.map(x=>x.gameId)).size!==input.length)throw Error('REQUEST_RESULTS_SCOPE');
 const reports=[],candidateRows=[],failures=[...p.withheld];
 for(const s of p.eligible){
  const x=input.find(r=>r.gameId===s.gameId);if(!x)throw Error('RESULT_MISSING');
  if(x.error){failures.push({gameId:s.gameId,date:s.date,reason:x.error});continue;}
  const {g,raw,rows}=matchSample(s,archives[Number(s.date.slice(0,4))]);
  try{const report=audit(g,raw,rows,x.source),c=candidates(g,raw,rows,x.source,report);if(!c.length)throw Error('NO_NONCONFLICTING_CANDIDATES');reports.push({...report,candidateRows:c.length});candidateRows.push(...c);}
  catch(e){failures.push({gameId:g.id,date:g.date,reason:e.message});}
 }
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports,schoolPdfRequests:p.eligible.length,failures},candidateRows};
 return expand(prior,next,archives);
}
// Candidate-only readiness: strictly prior same-season/team dates, never a forecast.
function candidateCoverage(rows){
 return [2024,2025].map(year=>{
  const groups=new Map();
  for(const r of rows.filter(r=>r.date.startsWith(String(year)))){
   const key=JSON.stringify([r.team,r.playerKey]),g=groups.get(key)??[];g.push(r);groups.set(key,g);
  }
  const cases=[],games=new Set(),players=new Set();
  for(const g of groups.values()){
   g.sort((a,b)=>a.date.localeCompare(b.date));
   const dates=new Set();
   for(const r of g){if(dates.has(r.date))throw Error('DUPLICATE_HISTORY_DATE');if(dates.size>=5){cases.push(r);games.add(r.gameId);players.add(r.playerKey);}dates.add(r.date);}
  }
  const counts={cases:cases.length,games:games.size,players:players.size},minimum={cases:100,games:30,players:20};
  const remaining=Object.fromEntries(Object.keys(minimum).map(k=>[k,Math.max(0,minimum[k]-counts[k])]));
  return {year,...counts,remaining,coverageReady:Object.values(remaining).every(x=>x===0),candidateOnly:true};
 });
}
function expand(prior,next,archives){
 const q=combine(prior,next,withExtension(archives));q.report.contract='ncaaf-gamebook-expansion-v17';
 q.report.ownTeamRecoveryVerified=true;
 q.report.newTargetGamesByYear=[2024,2025].map(year=>({year,games:next.report.reports.filter(r=>r.date.startsWith(String(year))).length}));
 q.report.publicEspnRequests=0;q.report.candidateCoverageBefore=candidateCoverage(prior.candidateRows);q.report.candidateCoverageAfter=candidateCoverage(q.candidateRows);return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=cumulativeBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v15.json','utf8')),archives),p=plan(archives,prior);
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_STAGE17_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else if(process.argv[2]==='audit'){
  const q=run(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),p),dest='.ncaaf-school-evidence/gamebook-expansion-v17.json';
  console.log('NCAAF_GAMEBOOK_STAGE17',JSON.stringify(q.report));
  if(!q.report.newTargetGamesByYear.every(y=>y.games>0))throw Error('ONE_OR_MORE_SEASONS_UNVERIFIED');
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={cumulativeBatch,validateManifest,plan,expand,candidateCoverage};
