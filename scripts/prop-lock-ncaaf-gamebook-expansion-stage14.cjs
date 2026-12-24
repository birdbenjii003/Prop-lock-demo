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
const source=require('./prop-lock-ncaaf-gamebook-expansion-stage12.json').find(s=>s.date==='2025-09-20');
const sample={...source,teams:{...source.teams,'Miami (FL)':'2390'},gameId:'401752709'};
function priorBatch(p,archives){
 const r=p?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v13'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.ownTeamRecoveryVerified!==true||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.archiveExtensionGames!==0||p.reports?.length!==70||p.candidateRows?.length!==2917||r.failures?.length!==1||r.failures[0].gameId!==sample.gameId||r.failures[0].date!==sample.date||r.failures[0].reason!=='GAMEBOOK_SCORE_CONFLICT')throw Error('STAGE13_CACHE_REQUIRED');
 const b={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:p.reports},candidateRows:p.candidateRows};validateBatch(b,withExtension(archives));return b;
}
function plan(archives,prior){
 const m=matchSample(sample,archives[2025]);
 if(m?.g.id!==sample.gameId||prior.report.reports.some(r=>r.gameId===sample.gameId))throw Error('MIAMI_GAME_SCOPE');
 return sample;
}
function finish(archives,prior,input){
 if(!Array.isArray(input)||input.length!==1||input[0].gameId!==sample.gameId||input[0].error||input[0].source?.rankLabelVerified!==true)throw Error('RANK_LABEL_RECOVERY_FAILED:'+JSON.stringify(input?.[0]?.error??null));
 const m=matchSample(sample,archives[2025]),r=audit(m.g,m.raw,m.rows,input[0].source),rows=candidates(m.g,m.raw,m.rows,input[0].source,r);
 if(!rows.length)throw Error('NO_NONCONFLICTING_CANDIDATES');
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',reports:[{...r,candidateRows:rows.length}],schoolPdfRequests:1,failures:[],verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false},candidateRows:rows};
 const q=combine(prior,next,withExtension(archives));
 q.report={...q.report,contract:'ncaaf-gamebook-expansion-v14',rootCause:'EXACT_RANKED_TEAM_LABEL',publicEspnRequests:0,ownTeamRecoveryVerified:true,florida2025Depth:histories(q.candidateRows.filter(r=>r.team==='57'&&r.date.startsWith('2025')))};
 return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=priorBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v13.json','utf8')),archives),p=plan(archives,prior);
 if(process.argv[2]==='plan')fs.writeFileSync(process.argv[3],JSON.stringify([p]));
 else if(process.argv[2]==='audit'){
  const q=finish(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));console.log('NCAAF_GAMEBOOK_STAGE14',JSON.stringify(q.report));fs.writeFileSync('.ncaaf-school-evidence/gamebook-expansion-v14.json',JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
