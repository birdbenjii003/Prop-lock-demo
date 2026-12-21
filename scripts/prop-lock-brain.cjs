'use strict';
// Phase 1: descriptive evidence orchestration. No scoring, forecasts, or provider calls.
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const {METHODS}=require('./research-evidence-gateway.cjs');
const {scanCandidates}=require('./prop-lock-brain-scan.cjs');
const {assessEvidence,assessDecision}=require('./prop-lock-brain-quality.cjs');
const {researchSlate}=require('./prop-lock-brain-live.cjs');
const CONTRACT='prop-lock-brain-v1';
const disabled={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,adjustedRange:null,combinedScore:null,marketLineVerified:false,calibrationVerified:false};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);

function alignment(refs){
 const above=refs.filter(r=>r.relation==='ABOVE'),below=refs.filter(r=>r.relation==='BELOW'),equal=refs.filter(r=>r.relation==='EQUAL');
 return {status:above.length&&below.length?'MIXED':above.length?'ABOVE_ONLY':below.length?'BELOW_ONLY':equal.length?'AT_LINE_ONLY':'NO_REFERENCE',above,below,equal};
}
// Accept only a normalized report produced by the shared gateway; never infer
// direction from diagnostic flags, ranges, or unsupported native statistics.
function reviewReport(report){
 const historical=alignment(report.historicalReferences),conditional=alignment(report.conditionalReferences);
 const historicalConflict=historical.status==='MIXED';
 const scenarioSensitivity=conditional.status==='MIXED';
 const historicalConditionalConflict=Boolean((historical.above.length&&conditional.below.length)||(historical.below.length&&conditional.above.length));
 const methods=Object.fromEntries(Object.entries(METHODS).map(([key,label])=>{
  const source=report.methods[key],refs=source.references;
  return [key,{label,sourceStatus:source.sourceStatus,hasReference:refs.length>0,historical:alignment(refs.filter(r=>r.kind==='HISTORICAL')),conditional:alignment(refs.filter(r=>r.kind==='CONDITIONAL'))}];
 }));
 const ranges=report.ranges.map(r=>({...r,lineRelation:report.line<r.low?'LINE_BELOW_RANGE':report.line>r.high?'LINE_ABOVE_RANGE':report.line===r.low&&report.line===r.high?'LINE_EQUALS_RANGE':report.line===r.low?'LINE_AT_LOW':report.line===r.high?'LINE_AT_HIGH':'LINE_INSIDE_RANGE'}));
 const gaps=[...new Set([...report.missing,...(methods.deepDive.historical.status==='NO_REFERENCE'?['MISSING_DEEP_DIVE_HISTORICAL_REFERENCE']:[])])];
 const sourceFlags=[...report.flags];
 const statuses={
  playerOut:report.status==='REPORTED_PLAYER_OUT',
  insufficientHistory:(report.status==='INSUFFICIENT_HISTORICAL_EVIDENCE'||report.sourceStatus==='INSUFFICIENT_HISTORICAL_EVIDENCE')||methods.deepDive.historical.status==='NO_REFERENCE',
  historicalConflict,scenarioSensitivity,historicalConditionalConflict,
  sourceFlagsPresent:sourceFlags.length>0,missingEvidence:gaps.length>0
 };
 const status=statuses.playerOut?'REPORTED_PLAYER_OUT':
  statuses.insufficientHistory?'INSUFFICIENT_HISTORICAL_EVIDENCE':
  historicalConflict?'HISTORICAL_CONFLICT_REVIEW':
  scenarioSensitivity||historicalConditionalConflict?'CONDITIONAL_SENSITIVITY_REVIEW':
  statuses.sourceFlagsPresent?'SOURCE_FLAGS_REVIEW':
  statuses.missingEvidence?'PARTIAL_RESEARCH':'DESCRIPTIVE_REVIEW';
 return {status,statuses,historical,conditional,methods,ranges,gaps,sourceFlags,
  evidenceDependence:{independentMethods:false,combinedScore:null},
  interpretation:'DESCRIPTIVE_REFERENCES_NOT_FORECASTS'};
}
function unavailable(source,reason){
 return {contract:CONTRACT,sport:source?.sport??null,status:'UNAVAILABLE',reason,review:null,quality:null,decision:null,report:null,details:null,...disabled};
}
function createBrain(data){
 const workspace=createWorkspace(data);
 function research(input={}){
  if(!obj(input)||(input.method!==undefined&&input.method!=='all'))return unavailable(null,'COMBINED_SELECTION_REQUIRED');
  const source=workspace.run({...input,method:'all'});
  if(source.status==='UNAVAILABLE')return unavailable(source,source.reason??'SOURCE_UNAVAILABLE');
  const report=source.report;
  if(report?.contract!=='prop-lock-research-report-v1')return unavailable(source,'NORMALIZED_REPORT_REQUIRED');
  const review=reviewReport(report),quality=assessEvidence(source);
  return {...source,contract:CONTRACT,status:review.status,sourceStatus:source.status,review,quality,decision:assessDecision(report,review,quality),...disabled};
 }
 const brain={search:workspace.search,research};
 const api={...brain,scan:input=>scanCandidates(brain,input)};
 return {...api,researchSlate:input=>researchSlate(api,input)};
}
// Automatically read retained NFL sources and select the applicable cutoff.
function researchPublishedNflMarkets(input,options){
 return require('./prop-lock-nfl-auto.cjs').researchPublishedNflMarkets(createBrain,input,options);
}
// No provider call: an explicit identity mapping is required for archived lines.
function researchArchivedNflQuotes(input,options={}){
 const path=require('node:path');
 const {loadEvidence}=require('./prop-lock-nfl-auto.cjs');
 const {bridgeArchivedQuotes}=require('./prop-lock-nfl-market-bridge.cjs');
 const snapshotAt=input?.snapshotAt??new Date().toISOString();
 const dir=options.liveDir??path.join(options.rootDir??path.join(__dirname,'..'),'data','live');
 const evidence=loadEvidence(dir,snapshotAt);
 const bridge=bridgeArchivedQuotes({...input,snapshotAt},evidence);
 const research=bridge.markets.length?researchPublishedNflMarkets({snapshotAt,markets:bridge.markets},options):null;
 return {bridge,research,marketLineVerified:false,identityMappingVerified:false,projection_enabled:false};
}
const {gradeCompletedNflResearch}=require('./prop-lock-nfl-outcomes.cjs');
module.exports={createBrain,reviewReport,researchPublishedNflMarkets,researchArchivedNflQuotes,gradeCompletedNflResearch};

