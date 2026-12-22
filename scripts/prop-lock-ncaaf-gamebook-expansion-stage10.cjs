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
const sample=require('./prop-lock-ncaaf-gamebook-expansion-stage9.json').find(x=>x.date==='2024-11-09');
const gameId='401628416';
function priorBatch(p,archives){
 const r=p?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v9'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.ownTeamRecoveryVerified!==true||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||p.reports?.length!==54||p.candidateRows?.length!==2223||r.failures?.length!==1||r.failures[0].gameId!==gameId||r.failures[0].date!==sample.date||r.failures[0].reason!=='GAMEBOOK_SCORE_CONFLICT')throw Error('STAGE9_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:p.reports},candidateRows:p.candidateRows};validateBatch(batch,withExtension(archives));return batch;
}
function plan(archives,prior){
 const m=matchSample(sample,archives[2024]);
 if(m?.g.id!==gameId||prior.report.reports.some(r=>r.gameId===gameId))throw Error('RIVALRY_GAME_SCOPE');
 return {...sample,gameId};
}
function finish(archives,prior,input){
 if(!Array.isArray(input)||input.length!==1||input[0].gameId!==gameId||input[0].error||input[0].source?.scoreAliasVerified!==true)throw Error('SCORE_ALIAS_RECOVERY_FAILED:'+JSON.stringify(input?.[0]?.error??null));
 const m=matchSample(sample,archives[2024]),r=audit(m.g,m.raw,m.rows,input[0].source),rows=candidates(m.g,m.raw,m.rows,input[0].source,r);
 if(!rows.length)throw Error('NO_NONCONFLICTING_CANDIDATES');
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',reports:[{...r,candidateRows:rows.length}],schoolPdfRequests:1,failures:[],verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false},candidateRows:rows};
 const q=combine(prior,next,withExtension(archives));
 q.report={...q.report,contract:'ncaaf-gamebook-expansion-v10',rootCause:'EXACT_TEAM_LABEL_ALIAS',publicEspnRequests:0,ownTeamRecoveryVerified:true,tennessee2024Depth:histories(q.candidateRows.filter(r=>r.team==='2633'&&r.date.startsWith('2024')))};
 return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=priorBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v9.json','utf8')),archives),p=plan(archives,prior);
 if(process.argv[2]==='plan')fs.writeFileSync(process.argv[3],JSON.stringify([p]));
 else if(process.argv[2]==='audit'){
  const q=finish(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));console.log('NCAAF_GAMEBOOK_STAGE10',JSON.stringify(q.report));fs.writeFileSync('.ncaaf-school-evidence/gamebook-expansion-v10.json',JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
