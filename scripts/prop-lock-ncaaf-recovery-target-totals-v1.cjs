'use strict';
// Independently transcribed official team totals, not individual outcomes.
// No network/paid API usage; compare exact game/date/team/score/loss with archive.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {teamProof}=require('./prop-lock-ncaaf-full-recovery-budget-v1.cjs');
const {pooled}=require('./prop-lock-ncaaf-recovery-role-pool-v2.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
const count=n=>Number.isSafeInteger(n)&&n>=0;
function reconcile(s,g,raw,ts){
 if(s.gameId!==g.id||s.date!==g.date||Object.keys(s.teams).length!==2||!s.url.startsWith('https://')||s.method!=='MANUAL_OFFICIAL_FULL_GAME_TEAM_FUMBLE_TOTALS')throw Error('SOURCE_IDENTITY');
 for(const t of [g.home,g.away]){
  const v=s.teams[t],a=raw.header.competitions[0].competitors.find(c=>c.team.id===t);
  if(!v||!a||v.score!==Number(a.score)||!count(v.fumbles)||!count(v.lost)||v.lost>v.fumbles||v.lost!==ts?.teams[t]?.['Team fumbles lost'])throw Error('SOURCE_TOTAL_CONFLICT');
 }
 return s.teams;
}
const mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
function run(){
 const a=loadAll(),q=read('full-recovery-budget-v1'),prev=read('recovery-role-pool-v2'),manifest=require('./prop-lock-ncaaf-recovery-target-totals-v1.json');
 if(q.report.games!==153||q.report.verifiedOutcomesAdded!==0||prev.contract!=='ncaaf-recovery-role-pool-v2'||manifest.length!==10||new Set(manifest.map(s=>s.gameId)).size!==10)throw Error('PRIOR_SCOPE');
 const priorIds=new Set(q.details.map(r=>r.gameId)),planned=new Set(prev.plans.flatMap(x=>x.selected.map(s=>s.gameId))),added=[],details=[],failures=[];
 for(const s of manifest){
  if(priorIds.has(s.gameId)||!planned.has(s.gameId))throw Error('TARGET_SCOPE');
  try{const {g,raw,rows}=archiveGame(a,s.gameId),totals=reconcile(s,g,raw,sourceTeamStats(raw,g));
   for(const t of [g.home,g.away]){const p=teamProof(g,t,rows,totals,[],[],new Set(),false);added.push(...p.proofs);details.push({id:g.id,team:t,date:g.date,status:p.status,proofs:p.proofs.length,max:p.max??null,sum:p.sum??null});}
  }catch(e){failures.push({id:s.gameId,reason:e.message});}
 }
 const results=[];
 for(const [mode,base] of Object.entries(q.proofs)){
  const proofs=[...base,...added],cases=[],byYear=[];
  for(const year of [2024,2025]){const archive=a[year],p=proofs.filter(r=>r.date.startsWith(String(year))),cutoff=buildCases('NCAAF',{rows:overlay(archive.rows,p)}).split.calibration;
   const r=pooled(archive.rows,p,cutoff,year===2024?'CALIBRATION':'HOLDOUT');cases.push(...r.cases);byYear.push({year,roleConfirmed:r.roleConfirmed,cases:r.cases.length,diagnostics:r.diagnostics});}
  const scopes=evaluate(cases).map(r=>{const c=cases.filter(x=>x.phase==='CALIBRATION'&&x.role===r.role),h=cases.filter(x=>x.phase==='HOLDOUT'&&x.role===r.role);return {...r,coverage:{calibrationGames:new Set(c.map(x=>x.game)).size,calibrationPlayers:new Set(c.map(x=>x.playerKey)).size,holdoutGames:new Set(h.map(x=>x.game)).size,holdoutPlayers:new Set(h.map(x=>x.playerKey)).size},comparison:h.length?{pairedCases:h.length,rolePoolMAE:mean(h.map(x=>Math.abs(x.actual-x.baseline))),genericPoolMAE:mean(h.map(x=>Math.abs(x.actual-x.generic)))}:null};});
  const individual=transfer(...[2024,2025].map(y=>({games:a[y].games,rows:overlay(a[y].rows,proofs.filter(c=>c.date.startsWith(String(y))))}))).results.filter(r=>r.stat==='Fumbles Recovered');
  results.push({mode,byYear,scopes,measuredScopes:scopes.filter(r=>r.metrics).length,individual});
 }
 const report={contract:'ncaaf-recovery-target-totals-v1',requested:manifest.length,verified:manifest.length-failures.length,failures,details,addedRows:added.length,results,verifiedOutcomesAdded:0,paidRequests:0,runnerSourceRequests:0,manualSourceReports:manifest.length,projection_enabled:false,calibrationVerified:false,limitations:['Manual official team-stat transcription, checked against archived identity, final scores and losses. Only explicit archive player totals and positive-action rows; no inferred unexhausted counts.','Same retrospective outcome-conditioned cohort and unchanged role/individual sample gates; not prospective or market grading.']};
 fs.writeFileSync('.ncaaf-school-evidence/recovery-target-totals-v1.json',JSON.stringify({report,added}));console.log('NCAAF_RECOVERY_TARGET_TOTALS_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={reconcile};
