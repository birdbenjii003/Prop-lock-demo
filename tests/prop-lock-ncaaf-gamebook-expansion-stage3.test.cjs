'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{cumulativeBatch,stage3}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage3.cjs');
const prior={report:{contract:'ncaaf-gamebook-expansion-v2',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,failures:[],priorVerifiedGames:8,newVerifiedGames:8},reports:[],candidateRows:[]};
test('reject unexpected or promoted previous cache',()=>{assert.throws(()=>cumulativeBatch(prior,{}),/PRIOR_STAGE2_CACHE_REQUIRED/);assert.throws(()=>cumulativeBatch({...prior,report:{...prior.report,verifiedOutcomesAdded:1}},{}),/PRIOR_STAGE2_CACHE_REQUIRED/);});
test('positive cumulative cache preserves all identities and counts',()=>{
 const archives={2024:{games:[],rows:[]},2025:{games:[],rows:[]}},q=structuredClone(prior);
 for(const year of [2024,2025])for(let i=1;i<=8;i++){
  const date=year+'-09-'+String(i).padStart(2,'0'),gameId=String(year)+'-'+i,g={id:gameId,date,home:'1',away:'2'};
  const n=i<=4?42:41;
  const rows=Array.from({length:n},(_,j)=>({gameId,date,team:'1',playerKey:'p'+j,interceptions:0,interceptionYards:0,defensiveRecoveries:0}));
  archives[year].games.push(g);archives[year].rows.push(...rows);q.candidateRows.push(...rows);
  q.reports.push({gameId,date,candidateRows:n,identityMatched:n,stats:{interceptions:{existingConflict:0}}});
 }
 const batch=cumulativeBatch(q,archives);
 assert.equal(batch.candidateRows.length,664);
 const empty={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:[],schoolPdfRequests:0,failures:[]},candidateRows:[]};
 const combined=stage3(batch,empty,archives);assert.equal(combined.report.contract,'ncaaf-gamebook-expansion-v3');assert.equal(combined.report.byYear[0].atLeastSixDates,41);assert.equal(combined.report.verifiedOutcomesAdded,0);
 assert.throws(()=>stage3(batch,batch,archives),/OVERLAPPING_STAGE_GAMES/);
});
