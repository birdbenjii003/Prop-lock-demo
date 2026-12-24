'use strict';
const fs=require('node:fs');
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
function extend(school,identity,prior,completeGames){
 const {selection}=require('./prop-lock-ncaaf-participant-shadow-v2.cjs'),picked=selection(school,identity),all=new Map(school.map(r=>[key(r),r])),match=new Map(picked.match.map(r=>[key(r),r])),starters=new Map(picked.starters.map(r=>[key(r),r]));
 let added=0,starterAdded=0;
 for(const r of prior){
  const original=all.get(key(r));if(!original||r.date!==original.date||['interceptions','interceptionYards','defensiveRecoveries'].some(k=>r[k]!==original[k]))throw Error('PRIOR_SCHOOL_VALUE_CONFLICT');
  // Prior normalized exact proof outside the full-list scope is valid for
  // the individual listed player, not proof of complete participation.
  if(completeGames.has(r.gameId))continue;
  if(!['defense','offense','substitute'].includes(r.participationRole)||match.has(key(r)))throw Error('PRIOR_IDENTITY_CONFLICT');
  match.set(key(r),original);added++;
  if(r.participationRole==='defense'){starters.set(key(r),original);starterAdded++;}
 }
 return {match:[...match.values()],starters:[...starters.values()],added,starterAdded};
}
function run(){
 const {loadAll,plan}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{overlay}=require('./prop-lock-ncaaf-school-shadow-benchmark.cjs'),{transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
 const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
 const a=loadAll(),books=read('gamebook-expansion-v19'),ids=read('school-roster-identity-probe-v2'),prior=read('participation-gamebook-v2'),previous=read('participant-shadow-v2');
 const planned=new Set(plan(a,books).map(r=>r.gameId)),complete=new Set(ids.results.map(r=>r.gameId)),verified=new Set(prior.report.byGame.map(r=>r.gameId));
 if(ids.report.matchedReports!==102||complete.size!==102||prior.report.contract!=='ncaaf-school-participation-gamebook-v2'||prior.report.verifiedOutcomesAdded!==0||prior.report.parsedGameReports+prior.report.failures.length!==129||prior.matches.some(r=>!verified.has(r.gameId)||!planned.has(r.gameId))||previous.contract!=='ncaaf-participant-shadow-v2'||previous.verifiedOutcomesAdded!==0)throw Error('PRIOR_SCOPE_CONFLICT');
 const p=extend(books.candidateRows,ids.identityCandidates,prior.matches,complete),results=[];
 for(const [cohort,rows] of [['EXACT_LISTED_PARTICIPANT_WITH_DEFENSIVE_TABLE',p.match],['EXACT_DEFENSIVE_STARTER_WITH_DEFENSIVE_TABLE',p.starters]]){
  const early=overlay(a[2024].rows,rows.filter(r=>r.date.startsWith('2024')),()=>true),late=overlay(a[2025].rows,rows.filter(r=>r.date.startsWith('2025')),()=>true);
  const x=transfer({games:a[2024].games,rows:early.rows},{games:a[2025].games,rows:late.rows}),scopes=x.results.filter(r=>['Defensive Interceptions','Interception Yards'].includes(r.stat));
  results.push({cohort,rows2024:early.selected,rows2025:late.selected,measuredScopes:scopes.filter(r=>r.metrics).length,scopes});
 }
 const report={contract:'ncaaf-participant-shadow-v3',addedExactIndividualWitnesses:p.added,addedStarters:p.starterAdded,results,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,independentHoldout:false,paidRequests:0,sourceRequests:0,limitations:['Incomplete game-level lists can establish exact individual participation only. No defensive snap or complete market grading claim.','No missing zeros inferred. Same five-prior and 100/30/20 gates.']};
 fs.writeFileSync('.ncaaf-school-evidence/participant-shadow-v3.json',JSON.stringify(report));console.log('NCAAF_PARTICIPANT_SHADOW_V3',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={extend};
