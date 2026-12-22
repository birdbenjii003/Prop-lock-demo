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
const manifest=require('./prop-lock-ncaaf-gamebook-expansion-stage9.json');
function cumulativeBatch(prior,archives){
 const r=prior?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v8'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.ownTeamRecoveryVerified!==true||r.failures?.length!==0||prior.reports?.length!==47||prior.candidateRows?.length!==1920)throw Error('PRIOR_STAGE8_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:prior.reports},candidateRows:prior.candidateRows};
 validateBatch(batch,withExtension(archives));return batch;
}
function validateManifest(items){
 if(items.length!==8||new Set(items.map(s=>s.url)).size!==8||[2024,2025].some(y=>items.filter(s=>s.date.startsWith(String(y))).length!==4))throw Error('MANIFEST_SCOPE');
 for(const s of items){const u=new URL(s.url);if(u.protocol!=='https:'||u.hostname!=='utsports.com'||u.username||u.password||u.port||u.search||u.hash||!/^\/documents\/download\/\d{4}\/\d{1,2}\/\d{1,2}\/[^/]+\.pdf$/i.test(u.pathname)||s.teams.Tennessee!=='2633')throw Error('NON_SCHOOL_URL');}
}
function plan(archives,prior,items=manifest){
 validateManifest(items);const eligible=[],withheld=[];
 for(const s of items){const m=matchSample(s,archives[Number(s.date.slice(0,4))]);if(!m){withheld.push({date:s.date,reason:'GAME_NOT_RETAINED'});continue;}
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
function expand(prior,next,archives){
 const q=combine(prior,next,withExtension(archives));q.report.contract='ncaaf-gamebook-expansion-v9';
 q.report.ownTeamRecoveryVerified=true;
 q.report.newTennesseeGamesByYear=[2024,2025].map(year=>({year,games:next.report.reports.filter(r=>r.date.startsWith(String(year))).length}));
 q.report.tennesseeDepth=[2024,2025].map(year=>({year,before:histories(prior.candidateRows.filter(r=>r.team==='2633'&&r.date.startsWith(String(year)))),after:histories(q.candidateRows.filter(r=>r.team==='2633'&&r.date.startsWith(String(year))))}));
 q.report.publicEspnRequests=0;return q;
}
if(require.main===module){try{
 const archives=loadArchives(),prior=cumulativeBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v8.json','utf8')),archives),p=plan(archives,prior);
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_STAGE9_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else if(process.argv[2]==='audit'){
  const q=run(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),p),dest='.ncaaf-school-evidence/gamebook-expansion-v9.json';
  console.log('NCAAF_GAMEBOOK_STAGE9',JSON.stringify(q.report));
  if(!q.report.newTennesseeGamesByYear.every(y=>y.games>0))throw Error('ONE_OR_MORE_SEASONS_UNVERIFIED');
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={cumulativeBatch,validateManifest,plan,expand};
