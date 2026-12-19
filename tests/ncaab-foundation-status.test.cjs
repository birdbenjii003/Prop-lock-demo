'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {decision,summarize}=require('../scripts/ncaab-foundation-status.cjs');
const {NBA_STATS}=require('../scripts/nba-history-foundation');
const stats=(overrides={})=>Object.fromEntries(Object.keys(NBA_STATS).map(k=>[k,{ownHistory:5,conditionalScenarios:5,opponentTeam:1,strictPeers:0,syntheticResultCases:50,...overrides}]));
test('bounded research is never mislabeled production or foundation complete',()=>{
 const d=decision({stats:stats()},{stats:stats()});assert.equal(d.boundedDescriptiveResearch,true);assert.equal(d.foundationComplete,false);assert.equal(d.productionEnabled,false);assert.equal(d.recommendation,'PROCEED_TO_NCAAF_FOUNDATION_KEEP_NCAAB_BOUNDED');assert.equal(d.gates.find(x=>x.id==='COMPARABLE_PLAYERS').status,'SPARSE_EVIDENCE');
});
test('one missing stat category blocks core research readiness',()=>{
 const s=stats();s.Points.ownHistory=0;
 assert.equal(decision({stats:s},{stats:stats()}).recommendation,'RESOLVE_NCAAB_CORE_EVIDENCE_FIRST');
});
test('unverified result grading and impossible coverage fail closed',()=>{
 const r={productionEnabled:false,foundationComplete:false,stats:Object.fromEntries(Object.keys(NBA_STATS).map(k=>[k,{reports:5,deepDiveReady:5,conditionalScenariosReady:5,opponentTeamReady:1,traitPeerReady:0}])),rangeStatus:stats()};
 const g={status:'SYNTHETIC_LINE_RESULT_COMPARISON_VALIDATED',verifiedMarket:false,calibrationReady:false,appearances:25,stats:Object.fromEntries(Object.keys(NBA_STATS).map(k=>[k,{cases:50}]))};
 const h={games:2,players:5,requests:0};assert.equal(summarize(r,g,h).stats.Points.ownHistory,5);
 assert.throws(()=>summarize(r,{...g,verifiedMarket:true},h));assert.throws(()=>summarize({...r,stats:{...r.stats,Points:{...r.stats.Points,opponentTeamReady:6}}},g,h));
});
