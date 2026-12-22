'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{combine,validateBatch}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
function batches(){
 const archives={2024:{games:[],rows:[]},2025:{games:[],rows:[]}};
 function batch(ids,year){
  const candidateRows=ids.map(i=>({gameId:String(year)+'-'+i,date:year+'-09-'+String(i).padStart(2,'0'),team:'1',playerKey:'p',interceptions:0,interceptionYards:0,defensiveRecoveries:0}));
  for(const r of candidateRows){archives[year].games.push({id:r.gameId,date:r.date,home:'1',away:'2'});archives[year].rows.push(r);}
  return {report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:candidateRows.map(r=>({gameId:r.gameId,date:r.date,candidateRows:1,identityMatched:1,stats:{interceptions:{existingConflict:0}}})),schoolPdfRequests:ids.length,failures:[]},candidateRows};
 }
 return {archives,a:batch([1,2,3,4],2024),b:batch([5,6],2024),c:batch([1,2,3,4],2025)};
}
test('combined histories count six distinct same-season dates, remain unpromoted',()=>{const {archives,a,b}=batches(),q=combine(a,b,archives);assert.equal(q.report.byYear[0].atLeastSixDates,1);assert.equal(q.report.byYear[0].fivePriorCandidateCases,1);assert.equal(q.report.verifiedOutcomesAdded,0);assert.equal(q.report.calibrationVerified,false);});
test('cannot combine duplicate games or mix season histories',()=>{const {archives,a,c}=batches();assert.throws(()=>combine(a,a,archives),/OVERLAPPING_STAGE_GAMES/);assert.equal(combine(a,c,archives).report.byYear.reduce((n,r)=>n+r.atLeastSixDates,0),0);});
test('reject duplicate or changed identity and conflicts',()=>{const {archives,a}=batches();const dup=structuredClone(a);dup.candidateRows.push(dup.candidateRows[0]);assert.throws(()=>validateBatch(dup,archives),/DUPLICATE_CANDIDATE/);const moved=structuredClone(a);moved.candidateRows[0].team='3';assert.throws(()=>validateBatch(moved,archives),/CANDIDATE_ARCHIVE_MISMATCH/);a.report.reports[0].stats.interceptions.existingConflict=1;assert.throws(()=>validateBatch(a,archives),/CONFLICTING_CANDIDATE/);});
