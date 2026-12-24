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
const manifest=require('./prop-lock-ncaaf-gamebook-expansion-stage19.json');
function cumulativeBatch(prior,archives){
 const r=prior?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v18'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.ownTeamRecoveryVerified!==true||r.failures?.length!==1||r.failures[0]?.gameId!=='401628373'||r.failures[0]?.reason!=='HTTPError'||prior.reports?.length!==128||prior.candidateRows?.length!==5318)throw Error('PRIOR_STAGE18_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:prior.reports},candidateRows:prior.candidateRows};
 validateBatch(batch,withExtension(archives));return batch;
}
function validateManifest(items){
 if(items.length!==1||JSON.stringify(items)!==JSON.stringify(manifest)||items[0].gameId!=='401628373'||items[0].url!=='https://arkansasrazorbacks.com/stats/football/2024/05TAMU.pdf')throw Error('MANIFEST_SCOPE');
}
function plan(archives,prior,items=manifest){
 validateManifest(items);const eligible=[],withheld=[];
 for(const s of items){let m;try{m=matchSample(s,archives[Number(s.date.slice(0,4))]);}catch(e){if(e.message!=='MANIFEST_ARCHIVE_SCORE_CONFLICT')throw e;withheld.push({gameId:s.gameId,date:s.date,reason:e.message});continue;}if(!m){withheld.push({gameId:s.gameId,date:s.date,reason:'GAME_NOT_RETAINED'});continue;}
 if(m.g.id!==s.gameId){withheld.push({gameId:s.gameId,date:s.date,reason:'MANIFEST_GAME_ID_CONFLICT'});continue;}
 if(prior.report.reports.some(r=>r.gameId===m.g.id)){withheld.push({gameId:s.gameId,date:s.date,reason:'ALREADY_RETAINED'});continue;}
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
 const extended=withExtension(archives),q=combine(prior,next,extended);q.report.contract='ncaaf-gamebook-expansion-v19';
 q.report.ownTeamRecoveryVerified=true;
 q.report.newTargetGamesByYear=[2024,2025].map(year=>({year,games:next.report.reports.filter(r=>r.date.startsWith(String(year))).length}));
 q.report.publicEspnRequests=0;q.report.candidateCoverageBefore=candidateCoverage(prior.candidateRows);q.report.candidateCoverageAfter=candidateCoverage(q.candidateRows);
 const {positive,targets}=require('./prop-lock-ncaaf-defensive-completion.cjs');
 const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),witness=new Map([2024,2025].flatMap(y=>extended[y].rows.map(r=>[key(r),r])));
 const positiveRows=q.candidateRows.filter(r=>positive(witness.get(key(r))));
 q.report.positiveDefenseActionRows=positiveRows.length;
 q.report.conditionalCoverage=candidateCoverage(positiveRows);
 const ids=new Set(q.reports.map(r=>r.gameId));q.report.remainingTargets=[2024,2025].map(year=>({year,teams:targets(extended[year],q.candidateRows.filter(r=>r.date.startsWith(String(year))),ids)}));
 return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=cumulativeBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v18.json','utf8')),archives),p=plan(archives,prior);
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_STAGE19_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else if(process.argv[2]==='audit'){
  const q=run(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),p),dest='.ncaaf-school-evidence/gamebook-expansion-v19.json';
  q.report.retryStatus=q.report.newVerifiedGames===1?'ALTERNATE_SOURCE_VERIFIED':'ALTERNATE_SOURCE_WITHHELD';
  console.log('NCAAF_GAMEBOOK_STAGE19',JSON.stringify(q.report));
  if(q.report.newVerifiedGames!==1&&q.report.failures.length!==1)throw Error('ALTERNATE_SOURCE_SCOPE');
  if(!q.report.candidateCoverageAfter.every(y=>y.coverageReady)||!q.report.conditionalCoverage.every(y=>y.coverageReady))throw Error('REGRESSION_IN_COVERAGE');
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={cumulativeBatch,validateManifest,plan,expand,candidateCoverage};
