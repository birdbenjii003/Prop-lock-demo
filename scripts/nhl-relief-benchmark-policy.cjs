'use strict';
// Historical model-comparison evidence, not a probability, projection, or role forecast.
const retained=require('../data/nhl/relief-benchmark-v2.json');
const stats=['saves','shotsAgainst','goalsAgainst'];
const safeCount=x=>Number.isSafeInteger(x)&&x>=0;
const finite=x=>Number.isFinite(x)&&x>=0;
const phaseReady=x=>x?.ready===true&&safeCount(x.cases)&&safeCount(x.games)&&safeCount(x.players)&&x.cases>=100&&x.games>=30&&x.players>=20&&x.games<=x.cases&&x.players<=x.cases;
const base={scope:'OBSERVED_RELIEF_APPEARANCES_ONLY',projectionEnabled:false,calibrationVerified:false,upcomingRoleConfirmed:false,baselineApprovedForPrediction:false,personalRateApprovedForPrediction:false};
function evaluateEvidence(evidence,stat,asOf){
 const unavailable=reason=>({...base,status:'UNAVAILABLE',reason,comparison:null});
 if(!stats.includes(stat)||typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf))return unavailable('INVALID_QUERY');
 if(evidence?.auditCompletedDate!=='2026-12-24'||evidence.sourceRun!==51562291678||evidence.sourceJob!==159360226123)return unavailable('UNVERIFIED_AUDIT_PROVENANCE');
 // Date-only research must not see evidence finalized that day or later.
 if(asOf<=evidence.auditCompletedDate)return unavailable('AUDIT_NOT_YET_AVAILABLE_AS_OF');
 const r=evidence.report,c=r?.comparison,v=r?.coverage;
 if(r?.contract!=='nhl-relief-personal-rate-v2'||r.source!=='SportsDataverse CC BY 4.0, upstream NHL'||r.projection_enabled!==false||r.calibrationVerified!==false||r.roleKnownPregame!==false||r.individualizedMeasuredScopesAdded!==0||r.verifiedOutcomesAdded!==0||r.paidRequests!==0||r.conditionalPersonalRateMeasuredScopes!==3)return unavailable('INVALID_AUDIT_CONTRACT');
 if(!safeCount(c?.retainedReliefRows)||c.retainedReliefRows<30||c.exact!==c.retainedReliefRows||c.missing!==0||c.conflicts!==0)return unavailable('SOURCE_OVERLAP_NOT_VERIFIED');
 if(!['REFERENCE','CALIBRATION','HOLDOUT'].every(k=>phaseReady(v?.[k])))return unavailable('INSUFFICIENT_CONDITIONAL_SAMPLE');
 if(!Array.isArray(r.results)||r.results.length!==stats.length||new Set(r.results.map(x=>x.stat)).size!==stats.length||!stats.every(k=>r.results.some(x=>x.stat===k)))return unavailable('INCOMPLETE_STAT_SCOPES');
 for(const x of r.results){
  const m=x.metrics;
  if(x.role!=='GOALIE:RELIEVER:CONDITIONAL_PERSONAL_RATE'||x.status!=='DESCRIPTIVE_BENCHMARK_MEASURED'||x.calibrationCases!==v.CALIBRATION.cases||x.holdoutCases!==v.HOLDOUT.cases||x.holdoutGames!==v.HOLDOUT.games||x.holdoutPlayers!==v.HOLDOUT.players||m?.usagePairedCases!==x.holdoutCases||![m?.baselineMAE,m?.pairedBaselineMAE,m?.pairedUsageMAE].every(finite)||m.baselineMAE!==m.pairedBaselineMAE)return unavailable('INVALID_PAIRED_EVALUATION');
 }
 const x=r.results.find(x=>x.stat===stat),m=x.metrics;
 const personalWorse=m.pairedUsageMAE>=m.pairedBaselineMAE;
 return {...base,status:personalWorse?'PERSONAL_RATE_NOT_IMPROVED':'EXPERIMENTAL_PERSONAL_RATE_IMPROVED',sourceRun:evidence.sourceRun,auditCompletedDate:evidence.auditCompletedDate,comparison:{stat,pairedCases:x.holdoutCases,games:x.holdoutGames,players:x.holdoutPlayers,pooledBaselineMAE:m.pairedBaselineMAE,personalRateMAE:m.pairedUsageMAE,personalMinusBaselineMAE:m.pairedUsageMAE-m.pairedBaselineMAE},researchDisposition:personalWorse?'RETAIN_POOLED_HISTORICAL_BENCHMARK_ONLY':'REQUIRES_NEW_INDEPENDENT_EVALUATION',limitations:['Retrospective observed relief appearances, not confirmed pregame role.','Synthetic lines and pooled interval/probability metrics are not sportsbook calibration.','No chance of entering, target workload, DNP or settlement model.','Previously inspected holdout cannot be reused for independent model selection.']};
}
const reliefBenchmark=(stat,asOf)=>evaluateEvidence(retained,stat,asOf);
module.exports={reliefBenchmark,evaluateEvidence};
