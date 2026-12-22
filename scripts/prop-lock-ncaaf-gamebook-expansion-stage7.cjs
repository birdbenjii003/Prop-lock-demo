'use strict';
const fs=require('node:fs'),path=require('node:path');
const {histories,loadArchives,matchSample,candidates}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {validateBatch,combine}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs');
const manifest=require('./prop-lock-ncaaf-gamebook-expansion-stage7.json');
function cumulativeBatch(prior,archives){
 const r=prior?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v6'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.ownTeamRecoveryVerified!==true||r.failures?.length!==0||prior.reports?.length!==39||prior.candidateRows?.length!==1597)throw Error('PRIOR_STAGE6_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:prior.reports},candidateRows:prior.candidateRows};
 validateBatch(batch,archives);return batch;
}
function validateManifest(items){
 if(items.length!==8||new Set(items.map(s=>s.url)).size!==8||[2024,2025].some(y=>items.filter(s=>s.date.startsWith(String(y))).length!==4))throw Error('MANIFEST_SCOPE');
 for(const s of items){const u=new URL(s.url);if(u.protocol!=='https:'||u.hostname!=='georgiadogs.com'||u.username||u.password||u.port||u.search||u.hash||!/^\/documents\/download\/\d{4}\/\d{1,2}\/\d{1,2}\/[^/]+\.pdf$/i.test(u.pathname)||s.teams.Georgia!=='61')throw Error('NON_SCHOOL_URL');}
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
 const q=combine(prior,next,archives);q.report.contract='ncaaf-gamebook-expansion-v7';
 q.report.ownTeamRecoveryVerified=true;
 q.report.newGeorgiaGamesByYear=[2024,2025].map(year=>({year,games:next.report.reports.filter(r=>r.date.startsWith(String(year))).length}));
 q.report.georgiaDepth=[2024,2025].map(year=>({year,before:depth(prior.candidateRows,year),after:depth(q.candidateRows,year)}));
 return q;
}
function depth(rows,year){
 return histories(rows.filter(r=>r.team==='61'&&r.date.startsWith(String(year))));
}
if(require.main===module){try{
 const archives=loadArchives(),prior=cumulativeBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v6.json','utf8')),archives),p=plan(archives,prior);
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_STAGE7_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else if(process.argv[2]==='audit'){
  const q=run(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),p),dest='.ncaaf-school-evidence/gamebook-expansion-v7.json';
  console.log('NCAAF_GAMEBOOK_STAGE7',JSON.stringify(q.report));
  if(!q.report.newGeorgiaGamesByYear.every(y=>y.games>0))throw Error('ONE_OR_MORE_SEASONS_UNVERIFIED');
  fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={cumulativeBatch,validateManifest,plan,expand,depth};
