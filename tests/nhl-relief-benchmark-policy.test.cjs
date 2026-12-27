'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reliefBenchmark,evaluateEvidence}=require('../scripts/nhl-relief-benchmark-policy.cjs');
const retained=require('../data/nhl/relief-benchmark-v2.json');
const date='2026-12-27';
test('all three observed relief rates failed to improve on paired pooled benchmark',()=>{
 for(const s of ['saves','shotsAgainst','goalsAgainst']){
  const x=reliefBenchmark(s,date);assert.equal(x.status,'PERSONAL_RATE_NOT_IMPROVED');
  assert.equal(x.comparison.pairedCases,107);assert.ok(x.comparison.personalMinusBaselineMAE>0);
  assert.equal(x.researchDisposition,'RETAIN_POOLED_HISTORICAL_BENCHMARK_ONLY');
  assert.equal(x.projectionEnabled,false);assert.equal(x.baselineApprovedForPrediction,false);
  assert.equal(x.personalRateApprovedForPrediction,false);assert.equal(x.calibrationVerified,false);
 }
});
test('no retrospective benchmark leakage into earlier or same-day queries',()=>{
 for(const d of ['2025-11-01','2026-12-24'])assert.equal(reliefBenchmark('saves',d).reason,'AUDIT_NOT_YET_AVAILABLE_AS_OF');
});
test('reject incomplete sample, conflicts, mismatched pairing, or promotion claims',()=>{
 for(const edit of [e=>e.report.coverage.HOLDOUT.games=29,e=>e.report.comparison.conflicts=1,e=>e.report.results.pop(),e=>e.report.results[0].metrics.usagePairedCases=106,e=>e.report.projection_enabled=true,e=>e.sourceRun=0]){
  const e=structuredClone(retained);edit(e);const x=evaluateEvidence(e,'saves',date);
  assert.equal(x.status,'UNAVAILABLE');assert.equal(x.comparison,null);assert.equal(x.projectionEnabled,false);
 }
});
test('even improved experimental metric does not authorize prediction',()=>{
 const e=structuredClone(retained);e.report.results[0].metrics.pairedUsageMAE=1;
 const x=evaluateEvidence(e,'saves',date);assert.equal(x.status,'EXPERIMENTAL_PERSONAL_RATE_IMPROVED');assert.equal(x.personalRateApprovedForPrediction,false);assert.equal(x.projectionEnabled,false);
});
