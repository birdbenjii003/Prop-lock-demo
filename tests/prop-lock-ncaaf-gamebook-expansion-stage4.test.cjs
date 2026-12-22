'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{cumulativeBatch,stage4}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage4.cjs');
const prior={report:{contract:'ncaaf-gamebook-expansion-v3',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,failures:[{gameId:'401752778',reason:'HTTPError'}],priorVerifiedGames:16,newVerifiedGames:7},reports:[],candidateRows:[]};
function fixture(){
 const archives={2024:{games:[],rows:[]},2025:{games:[],rows:[]}},q=structuredClone(prior);
 function add(year,i,n,gameId=String(year)+'-'+i){
  const date=year+'-09-'+String(i).padStart(2,'0'),g={id:gameId,date,home:'1',away:'2'};
  const rows=Array.from({length:n},(_,j)=>({gameId,date,team:'1',playerKey:'p'+j,interceptions:0,interceptionYards:0,defensiveRecoveries:0}));
  archives[year].games.push(g);archives[year].rows.push(...rows);
  return {rows,r:{gameId,date,candidateRows:n,identityMatched:n,stats:{interceptions:{existingConflict:0}}}};
 }
 for(const year of [2024,2025])for(let i=1;i<=(year===2024?12:11);i++){
  const {rows,r}=add(year,i,42+(year===2024&&i<=3?1:0));q.candidateRows.push(...rows);q.reports.push(r);
 }
 const {rows,r}=add(2025,12,42,'401752778');
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:[r],schoolPdfRequests:1,failures:[]},candidateRows:rows};
 return {archives,q,next};
}
test('reject incomplete or altered prior evidence',()=>{assert.throws(()=>cumulativeBatch(prior,{}),/PRIOR_STAGE3_CACHE_REQUIRED/);const {archives,q}=fixture();q.report.failures[0].gameId='wrong';assert.throws(()=>cumulativeBatch(q,archives),/PRIOR_STAGE3_CACHE_REQUIRED/);});
test('retry becomes recovered only with newly matched records, cumulative history remains unpromoted',()=>{const {archives,q,next}=fixture(),b=cumulativeBatch(q,archives),out=stage4(b,next,archives);assert.equal(b.candidateRows.length,969);assert.equal(out.report.recoveredPriorHttpFailure,true);assert.equal(out.candidateRows.length,1011);assert.equal(out.report.calibrationVerified,false);assert.equal(out.report.verifiedOutcomesAdded,0);assert.throws(()=>stage4(b,b,archives),/OVERLAPPING_STAGE_GAMES/);});
