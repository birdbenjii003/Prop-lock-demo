'use strict';
const fs=require('node:fs'),path=require('node:path');
const {histories,loadArchives,plan,run}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const manifest=require('./prop-lock-ncaaf-gamebook-expansion-stage2.json');
const priorFile='.ncaaf-school-evidence/gamebook-expansion-v1.json';
function validateBatch(batch,archives){
 if(!batch||batch.report?.contract!=='ncaaf-gamebook-expansion-v1'||batch.report.verifiedOutcomesAdded!==0||batch.report.calibrationVerified!==false||batch.report.projection_enabled!==false||!Array.isArray(batch.candidateRows)||!Array.isArray(batch.report.reports))throw Error('INVALID_BATCH');
 const reports=new Map();
 for(const r of batch.report.reports){
  if(reports.has(r.gameId))throw Error('DUPLICATE_GAME');
  const a=archives[Number(r.date.slice(0,4))],g=a?.games.find(g=>g.id===r.gameId&&g.date===r.date);
  if(!g||!Number.isSafeInteger(r.candidateRows)||r.candidateRows<0||r.candidateRows>r.identityMatched)throw Error('REPORT_GAME_MISMATCH');
  reports.set(r.gameId,{r,g,count:0,keys:new Set(a.rows.filter(x=>x.gameId===g.id).map(x=>JSON.stringify([x.team,x.playerKey])))});
 }
 const seen=new Set();
 for(const r of batch.candidateRows){
  const match=reports.get(r.gameId),k=JSON.stringify([r.gameId,r.team,r.playerKey]);
  if(seen.has(k))throw Error('DUPLICATE_CANDIDATE');
  if(!match||r.date!==match.g.date||!match.keys.has(JSON.stringify([r.team,r.playerKey]))||![r.interceptions,r.interceptionYards,r.defensiveRecoveries].every(Number.isSafeInteger)||r.interceptions<0||r.defensiveRecoveries<0)throw Error('CANDIDATE_ARCHIVE_MISMATCH');
  if(Object.values(match.r.stats).some(s=>s.existingConflict>0))throw Error('CONFLICTING_CANDIDATE');
  seen.add(k);match.count++;
 }
 for(const m of reports.values())if(m.count!==m.r.candidateRows)throw Error('CANDIDATE_COUNT_MISMATCH');
}
function combine(prior,next,archives){
 validateBatch(prior,archives);validateBatch(next,archives);
 const reports=[...prior.report.reports,...next.report.reports];
 if(new Set(reports.map(r=>r.gameId)).size!==reports.length)throw Error('OVERLAPPING_STAGE_GAMES');
 const candidateRows=[...prior.candidateRows,...next.candidateRows];
 const byYear=[2024,2025].map(year=>{
  const rr=reports.filter(r=>r.date.startsWith(String(year))),rows=candidateRows.filter(r=>r.date.startsWith(String(year)));
  const teamGames=new Map();for(const r of rows){const games=teamGames.get(r.team)??new Set();games.add(r.gameId);teamGames.set(r.team,games);}
  return {year,verifiedGames:rr.length,candidateRows:rows.length,...histories(rows),mostCoveredTeams:[...teamGames].map(([team,games])=>({team,games:games.size})).sort((a,b)=>b.games-a.games).slice(0,3)};
 });
 return {report:{contract:'ncaaf-gamebook-expansion-v2',priorVerifiedGames:prior.report.reports.length,newVerifiedGames:next.report.reports.length,newSchoolPdfRequests:next.report.schoolPdfRequests,priorCandidateRows:prior.candidateRows.length,newCandidateRows:next.candidateRows.length,cfbdRequests:0,oddsRequests:0,byYear,failures:next.report.failures,newReports:next.report.reports,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false},candidateRows,reports};
}
function priorBatch(archives){
 const prior=JSON.parse(fs.readFileSync(priorFile,'utf8'));validateBatch(prior,archives);
 if(prior.report.reports.length!==8||prior.candidateRows.length!==335||prior.report.failures.length!==0)throw Error('PRIOR_VERIFIED_CACHE_REQUIRED');
 return prior;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=priorBatch(archives),p=plan(archives,manifest);
 if(p.eligible.some(r=>prior.report.reports.some(x=>x.gameId===r.gameId)))throw Error('OVERLAPPING_STAGE_GAMES');
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_GAMEBOOK_STAGE2_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else if(process.argv[2]==='audit'){
  const next=run(archives,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),manifest),q=combine(prior,next,archives),dest='.ncaaf-school-evidence/gamebook-expansion-v2.json';
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));console.log('NCAAF_GAMEBOOK_STAGE2',JSON.stringify(q.report));
  if(!next.report.byYear.every(y=>y.verifiedGames>0))throw Error('ONE_OR_MORE_SEASONS_UNVERIFIED');
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={validateBatch,combine};
