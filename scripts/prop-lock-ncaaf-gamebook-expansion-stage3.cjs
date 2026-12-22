'use strict';
const fs=require('node:fs'),path=require('node:path');
const {loadArchives,plan,run}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {validateBatch,combine}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const manifest=require('./prop-lock-ncaaf-gamebook-expansion-stage3.json');
const priorFile='.ncaaf-school-evidence/gamebook-expansion-v2.json';
// Convert the verified cumulative cache into the batch contract, without changing
// its evidence or allowing any promotion of incomplete records.
function cumulativeBatch(prior,archives){
 const r=prior?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v2'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.failures?.length!==0||r.priorVerifiedGames!==8||r.newVerifiedGames!==8||prior.reports?.length!==16||prior.candidateRows?.length!==664)throw Error('PRIOR_STAGE2_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:prior.reports},candidateRows:prior.candidateRows};
 validateBatch(batch,archives);return batch;
}
function stage3(prior,next,archives){
 const q=combine(prior,next,archives);
 q.report.contract='ncaaf-gamebook-expansion-v3';
 return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=cumulativeBatch(JSON.parse(fs.readFileSync(priorFile,'utf8')),archives),p=plan(archives,manifest);
 if(p.eligible.some(r=>prior.report.reports.some(x=>x.gameId===r.gameId)))throw Error('OVERLAPPING_STAGE_GAMES');
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_GAMEBOOK_STAGE3_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else if(process.argv[2]==='audit'){
  const next=run(archives,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),manifest),q=stage3(prior,next,archives),dest='.ncaaf-school-evidence/gamebook-expansion-v3.json';
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));console.log('NCAAF_GAMEBOOK_STAGE3',JSON.stringify(q.report));
  if(!next.report.byYear.every(y=>y.verifiedGames>0))throw Error('ONE_OR_MORE_SEASONS_UNVERIFIED');
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={cumulativeBatch,stage3};
