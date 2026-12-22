'use strict';
const fs=require('node:fs'),path=require('node:path');
const {loadArchives,matchSample,candidates}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {validateBatch,combine}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs');
const sample=require('./prop-lock-ncaaf-gamebook-expansion-stage4.json').find(s=>s.date==='2025-08-30');
const target='401752665';
function cumulativeBatch(prior,archives){
 const r=prior?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v4'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.recoveredPriorHttpFailure!==true||r.failures?.length!==1||r.failures[0]?.gameId!==target||r.failures[0]?.reason!=='ZERO_COUNT_YARDS_CONFLICT'||prior.reports?.length!==30||prior.candidateRows?.length!==1249)throw Error('PRIOR_STAGE4_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:prior.reports},candidateRows:prior.candidateRows};
 validateBatch(batch,archives);return batch;
}
function recover(prior,next,archives){
 if(next.report.reports.length!==1||next.report.reports[0].gameId!==target||!next.candidateRows.length||next.report.failures.length!==0)throw Error('RECOVERY_NOT_VERIFIED');
 const q=combine(prior,next,archives);
 q.report.contract='ncaaf-gamebook-expansion-v5';q.report.ownTeamRecoveryVerified=true;
 return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=cumulativeBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v4.json','utf8')),archives);
 const match=matchSample(sample,archives[2025]);if(match?.g.id!==target||prior.report.reports.some(r=>r.gameId===target))throw Error('WRONG_RECOVERY_GAME');
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify({...sample,gameId:target}));console.log('NCAAF_STAGE5_PLAN',JSON.stringify({gameId:target,schoolRequests:1}));}
 else if(process.argv[2]==='audit'){
  const x=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));if(x.gameId!==target||x.ownTeamRecoveryVerified!==true)throw Error('OWN_FUMBLE_PROOF_REQUIRED');
  const {g,raw,rows}=match,r=audit(g,raw,rows,x.source),c=candidates(g,raw,rows,x.source,r);
  if(!c.length){console.log('NCAAF_STAGE5_WITHHELD',JSON.stringify(r));throw Error('RECOVERY_CONFLICT_WITH_ARCHIVE');}
  const next={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:[{...r,candidateRows:c.length}],schoolPdfRequests:1,failures:[]},candidateRows:c};
  const q=recover(prior,next,archives),dest='.ncaaf-school-evidence/gamebook-expansion-v5.json';
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));console.log('NCAAF_GAMEBOOK_STAGE5',JSON.stringify(q.report));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={cumulativeBatch,recover};
