'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {cumulativeBatch,recover}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage5.cjs');
function fixture(){
 const archives={2024:{games:[],rows:[]},2025:{games:[],rows:[]}},q={report:{contract:'ncaaf-gamebook-expansion-v4',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,recoveredPriorHttpFailure:true,failures:[{gameId:'401752665',reason:'ZERO_COUNT_YARDS_CONFLICT'}]},reports:[],candidateRows:[]};
 function add(year,i,n,id=year+'-'+i){
  const date=year+'-09-'+String(i).padStart(2,'0'),g={id,date,home:'1',away:'2'};
  const rows=Array.from({length:n},(_,j)=>({gameId:id,date,team:'1',playerKey:'p'+j,interceptions:0,interceptionYards:0,defensiveRecoveries:0}));
  archives[year].games.push(g);archives[year].rows.push(...rows);
  return {rows,r:{gameId:id,date,candidateRows:n,identityMatched:n,stats:{interceptions:{existingConflict:0}}}};
 }
 let k=0;for(const year of [2024,2025])for(let i=1;i<=15;i++){const {rows,r}=add(year,i,41+(k++<19?1:0));q.reports.push(r);q.candidateRows.push(...rows);}
 const {rows,r}=add(2025,16,30,'401752665');
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:[r],schoolPdfRequests:1,failures:[]},candidateRows:rows};
 return {archives,q,next};
}
test('recover only intended game and preserve all unpromoted rows',()=>{const {archives,q,next}=fixture(),p=cumulativeBatch(q,archives),r=recover(p,next,archives);assert.equal(r.candidateRows.length,1279);assert.equal(r.reports.length,31);assert.equal(r.report.verifiedOutcomesAdded,0);assert.equal(r.report.calibrationVerified,false);assert.equal(r.report.ownTeamRecoveryVerified,true);});
test('reject missing prior proof, wrong game, empty recovery and archived conflicts',()=>{const {archives,q,next}=fixture(),p=cumulativeBatch(q,archives);q.report.recoveredPriorHttpFailure=false;assert.throws(()=>cumulativeBatch(q,archives),/PRIOR_STAGE4/);assert.throws(()=>recover(p,{...next,candidateRows:[]},archives),/RECOVERY_NOT_VERIFIED/);next.report.reports[0].stats.interceptions.existingConflict=1;assert.throws(()=>recover(p,next,archives),/CONFLICTING_CANDIDATE/);next.report.reports[0].gameId='wrong';assert.throws(()=>recover(p,next,archives),/RECOVERY_NOT_VERIFIED/);});
