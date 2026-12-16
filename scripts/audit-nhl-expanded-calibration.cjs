'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {mergeSchedules,select,collectBatch}=require('./nhl-history-cache.cjs');
const {audit:opportunityVolumeAudit}=require('./nhl-deep-dive-opportunity-volume-audit.cjs');
const {audit:advancedUsageAudit}=require('./nhl-deep-dive-advanced-usage-audit.cjs');
const {audit:traitAudit}=require('./nhl-trait-final-audit.cjs');
const {audit:endToEndScenarioAudit}=require('./nhl-scenario-end-to-end.cjs');
const {audit:playerImpactAudit}=require('./nhl-scenario-player-impact-audit.cjs');
const {audit:scenarioAdaptive}=require('./nhl-scenario-adaptive.cjs');
const {audit:scenarioCalibration}=require('./nhl-scenario-calibration.cjs');
const {audit:scenarioAudit}=require('./nhl-scenario-final-audit.cjs');
const {audit:finalAudit}=require('./nhl-deep-dive-final-audit.cjs');
const {audit:weightingAudit}=require('./nhl-deep-dive-weighting.cjs');
const {conflictReasons,pendingReasons,fields}=require('./nhl-history-foundation.cjs');
const {backtest}=require('./nhl-backtest.cjs');
const clubs='ANA BOS BUF CAR CBJ CGY CHI COL DAL DET EDM FLA LAK MIN MTL NJD NSH NYI NYR OTT PHI PIT SEA SJS STL TBL TOR UTA VAN VGK WPG WSH'.split(' ');
function gate(games,x,target=192){
 assert.ok([192,384].includes(target),'Unsupported target');
 assert.equal(games.length,target,'Incomplete selected schedule');
 assert.equal(x.requests,0,'Offline audit must not fetch');
 assert.equal(x.failures.length,0,'Rejected cached games');
 assert.equal(x.completed.length+x.partial.length,target,'Incomplete cached sample');
 assert.equal(new Set([...x.completed,...x.partial]).size,target);
 const selected=new Set(games.map(g=>g.gameId));
 assert.ok([...x.completed,...x.partial].every(id=>selected.has(id)),'Unexpected game identity');
 assert.equal(x.teamsCovered,32,'Incomplete team representation');
 assert.ok(x.withheld.every(r=>['NO_ICE_TIME',...conflictReasons,...pendingReasons].includes(r.reason)),'Unexpected withheld row');
}
async function main(){
 const target=Number(process.env.NHL_HISTORY_TARGET||192);
 assert.ok([192,384].includes(target));
 const dir=process.env.NHL_CACHE_DIR||'.nhl-cache';
 const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
 const games=select(mergeSchedules(clubs.map(c=>read('schedule-'+c+'.json'))),target);
 const cache=new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')]));
 const x=await collectBatch(games,cache,async()=>{throw Error('Offline fetch prohibited');},0,true);
 gate(games,x,target);
 const excluded=x.withheld.filter(r=>r.reason!=='NO_ICE_TIME');
 const excludedKeys=new Set(excluded.map(r=>String(r.gameId)+':'+r.playerId));
 assert.ok(x.rows.every(r=>!excludedKeys.has(r.gameId+':'+r.playerId)),'Quarantined record admitted');
 assert.ok(excluded.every(r=>x.partial.includes(r.gameId)),'Untracked exclusion');
 console.log('NHL_CALIBRATION_INPUT',JSON.stringify({target,excluded,exploratoryOnly:true,completed:x.completed.length,partial:x.partial,reused:x.reused,requests:x.requests,teams:x.teamsCovered,rows:x.rows.length,playerDepth:x.playerDepth}));
 if(process.env.NHL_USAGE_ONLY==='true'){
  assert.notEqual(process.env.NHL_SCENARIO_ONLY,'true','Conflicting audit modes');
  assert.notEqual(process.env.NHL_WEIGHTING_ONLY,'true','Conflicting audit modes');
  const start=Date.now(),usage=advancedUsageAudit(x.rows);
  console.log('NHL_ADVANCED_USAGE_AUDIT',JSON.stringify(usage));
  const opportunity=opportunityVolumeAudit(x.rows);
  assert.equal(opportunity.status,'OPPORTUNITY_VOLUME_INTEGRITY_AUDIT');
  assert.equal(opportunity.productionEnabled,false);
  console.log('NHL_OPPORTUNITY_VOLUME_AUDIT',JSON.stringify(opportunity));
  console.log('NHL_USAGE_ONLY_COMPLETE',JSON.stringify({elapsedMs:Date.now()-start,requests:x.requests}));
  return;
 }
 if(process.env.NHL_SCENARIO_ONLY==='true'){
  assert.notEqual(process.env.NHL_WEIGHTING_ONLY,'true','Conflicting audit modes');
  const start=Date.now();
  const adaptive=scenarioAdaptive(x.rows),baseline=scenarioCalibration(x.rows);
  assert.equal(adaptive.games,baseline.games);
  assert.equal(adaptive.games+adaptive.rejected,target);
  assert.equal(adaptive.productionEnabled,false);
  for(const b of Object.values(adaptive.results)){
   assert.ok(b.cases>0);
   assert.equal(b.models.adaptive.n,b.models.league.n);
   assert.ok(Object.values(b.models).every(m=>m.n===b.cases&&Number.isFinite(m.brier)&&Number.isFinite(m.logLoss)));
  }
  console.log('NHL_SCENARIO_ADAPTIVE_AUDIT',JSON.stringify(adaptive));
  console.log('NHL_SCENARIO_CALIBRATION_AUDIT',JSON.stringify(baseline));
  const impact=playerImpactAudit(x.rows);
  assert.equal(Object.keys(impact.results).length,11);
  assert.ok(Object.values(impact.results).every(b=>b.players>0&&b.ready+b.withheld===b.players));
  assert.equal(impact.unifiedStatus,'UNIFIED_EVIDENCE_INTEGRITY_AUDIT');
  assert.ok(Object.values(impact.results).every(b=>b.unifiedReady===b.ready&&b.unifiedWithheld===b.withheld&&b.matchedFrequencies+b.frequencyWithheld===b.contrasts));
  assert.ok(Object.values(impact.results).some(b=>b.matchedFrequencies>0),'No matched historical frequency evidence');
  console.log('NHL_SCENARIO_PLAYER_IMPACT_AUDIT',JSON.stringify(impact));
  console.log('NHL_SCENARIO_UNIFIED_AUDIT',JSON.stringify({status:impact.unifiedStatus,results:Object.fromEntries(Object.entries(impact.results).map(([k,b])=>[k,{ready:b.unifiedReady,withheld:b.unifiedWithheld,matchedFrequencies:b.matchedFrequencies,frequencyWithheld:b.frequencyWithheld}])),productionEnabled:false,requests:x.requests}));
  const e2e=endToEndScenarioAudit(x.rows);
  assert.equal(e2e.productionEnabled,false);
  console.log('NHL_SCENARIO_END_TO_END_AUDIT',JSON.stringify(e2e));
  console.log('NHL_SCENARIO_ONLY_COMPLETE',JSON.stringify({elapsedMs:Date.now()-start,requests:x.requests}));
  return;
 }
 console.log('NHL_DEEP_DIVE_WEIGHTING_AUDIT',JSON.stringify(weightingAudit(x.rows,fields)));
 const final=finalAudit(x.rows);
 assert.equal(Object.keys(final.results).length,11);
 assert.ok(Object.values(final.results).every(r=>r.ready>0&&r.insufficient>0));
 console.log('NHL_DEEP_DIVE_FINAL_AUDIT',JSON.stringify(final));
 console.log('NHL_SCENARIO_ADAPTIVE_AUDIT',JSON.stringify(scenarioAdaptive(x.rows)));
 const likelihood=scenarioCalibration(x.rows);
 console.log('NHL_SCENARIO_CALIBRATION_AUDIT',JSON.stringify(likelihood));
 const scenario=scenarioAudit(x.rows);
 assert.equal(Object.keys(scenario.results).length,11);
 assert.ok(Object.values(scenario.results).every(r=>r.ready>0&&r.insufficient>0));
 console.log('NHL_SCENARIO_FINAL_AUDIT',JSON.stringify(scenario));
 const trait=traitAudit(x.rows);
 assert.equal(Object.keys(trait.results).length,11);
 assert.ok(Object.values(trait.results).every(r=>r.cases>0&&r.ready+r.insufficient===r.cases));
 console.log('NHL_TRAIT_FINAL_AUDIT',JSON.stringify(trait));
 if(process.env.NHL_WEIGHTING_ONLY==='true')return;
 const b=backtest(x.rows);
 assert.equal(Object.keys(b.results).length,11);
 assert.equal(Object.keys(b.intervalEvaluation).length,11);
 assert.ok(Object.values(b.results).every(v=>v.cases>0),'Missing stat test cases');
 for(const m of Object.values(b.intervalEvaluation))for(const e of Object.values(m))assert.equal(e.productionEnabled,false);
 console.log('NHL_EXPANDED_CALIBRATION_AUDIT',JSON.stringify(b));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={gate};
