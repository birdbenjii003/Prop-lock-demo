'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reviewReport}=require('../scripts/prop-lock-brain.cjs');
const {METHODS}=require('../scripts/research-evidence-gateway.cjs');
const ref=(method,value,kind='HISTORICAL')=>({method,label:method+' '+value,value,kind,relation:value>10?'ABOVE':value<10?'BELOW':'EQUAL'});
const deep=v=>ref('Deep Dive',v),trait=v=>ref('Trait Match',v),scenario=v=>ref('Scenarios',v,'CONDITIONAL');
function report(refs,extra={}){
 return {line:10,status:'DESCRIPTIVE_EVIDENCE',historicalReferences:refs.filter(r=>r.kind==='HISTORICAL'),conditionalReferences:refs.filter(r=>r.kind==='CONDITIONAL'),methods:Object.fromEntries(Object.entries(METHODS).map(([k,label])=>[k,{sourceStatus:'FIXTURE',references:refs.filter(r=>r.method===label)}])),ranges:[],missing:[],flags:[],...extra};
}
test('historical disagreement remains distinct from conditional sensitivity',()=>{
 const result=reviewReport(report([deep(12),trait(8),scenario(11)]));
 assert.equal(result.status,'HISTORICAL_CONFLICT_REVIEW');
 assert.equal(result.historical.status,'MIXED');
 assert.equal(result.conditional.status,'ABOVE_ONLY');
 assert.equal(result.statuses.historicalConditionalConflict,true);
 assert.equal(result.statuses.scenarioSensitivity,false);
});
test('hypothetical changes are not historical conflicts or forecast votes',()=>{
 const result=reviewReport(report([deep(12),trait(14),scenario(8),scenario(13)]));
 assert.equal(result.status,'CONDITIONAL_SENSITIVITY_REVIEW');
 assert.equal(result.historical.status,'ABOVE_ONLY');
 assert.equal(result.statuses.historicalConflict,false);
 assert.equal(result.statuses.scenarioSensitivity,true);
 assert.equal(result.evidenceDependence.combinedScore,null);
});
test('no references or conditional-only references cannot establish sufficient history',()=>{
 for(const refs of [[],[scenario(8)],[trait(12),scenario(11)]]){
  const result=reviewReport(report(refs));assert.equal(result.status,'INSUFFICIENT_HISTORICAL_EVIDENCE');assert.ok(result.gaps.includes('MISSING_DEEP_DIVE_HISTORICAL_REFERENCE'));
 }
});
test('equal references stay neutral; ranges are labeled independently',()=>{
 const result=reviewReport(report([deep(10),trait(10),scenario(10)],{ranges:[[8,12],[10,12],[8,10],[10,10],[11,14],[1,8]].map(([low,high])=>({source:'fixture',kind:'OBSERVED',low,high}))}));
 assert.equal(result.status,'DESCRIPTIVE_REVIEW');
 assert.equal(result.historical.status,'AT_LINE_ONLY');
 assert.equal(result.conditional.status,'AT_LINE_ONLY');
 assert.deepEqual(result.ranges.map(r=>r.lineRelation),['LINE_INSIDE_RANGE','LINE_AT_LOW','LINE_AT_HIGH','LINE_EQUALS_RANGE','LINE_BELOW_RANGE','LINE_ABOVE_RANGE']);
});
test('absence overrides all evidence; diagnostic flags do not invent directional conflicts',()=>{
 const refs=[deep(12),trait(12),scenario(12)];
 const absent=reviewReport(report([deep(12)],{status:'REPORTED_PLAYER_OUT',missing:['NO_CURRENT_CONTEXT']}));
 assert.equal(absent.status,'REPORTED_PLAYER_OUT');assert.equal(absent.statuses.missingEvidence,true);
 const flags=reviewReport(report(refs,{flags:['SOURCE_CONTEXT_FLAG']}));
 assert.equal(flags.status,'SOURCE_FLAGS_REVIEW');assert.equal(flags.statuses.historicalConflict,false);
 const partial=reviewReport(report(refs,{missing:['MISSING_INJURY']}));assert.equal(partial.status,'PARTIAL_RESEARCH');
});

const {scanCandidates,MAX_CANDIDATES}=require('../scripts/prop-lock-brain-scan.cjs');
test('scan caps work, caches exact name searches, and rejects truncated name results',()=>{
 let searchCalls=0,researchCalls=0;
 const mock={search(){searchCalls++;return {status:'HISTORICAL_PLAYER_SEARCH',totalMatches:101,players:[{name:'Fixture',playerKey:'nba:1'}]};},research(){researchCalls++;throw Error('should not research unresolved names');}};
 const scan=scanCandidates(mock,{asOf:'2025-11-11',candidates:Array.from({length:MAX_CANDIDATES},(_,i)=>({id:String(i),sport:'NBA',playerName:'Fixture',stat:'Points',line:20}))});
 assert.equal(scan.status,'NO_RESEARCH_AVAILABLE');assert.equal(scan.counts.submitted,50);assert.equal(searchCalls,1);assert.equal(researchCalls,0);
 assert.ok(scan.rows.every(r=>r.reason==='PLAYER_SEARCH_INCOMPLETE'));
});
