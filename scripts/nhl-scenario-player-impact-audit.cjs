'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {gameScript}=require('./nhl-scenario-game-script.cjs');
const {playerImpact}=require('./nhl-scenario-player-impact.cjs');
const {scenarioSummary}=require('./nhl-scenario-summary.cjs');
function audit(rows){
 const groups=new Map(),goalies=new Map(),results={};
 for(const r of rows){
  const k=r.playerKey+':'+r.role;
  if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);
  if(r.role==='GOALIE'){if(!goalies.has(r.gameId))goalies.set(r.gameId,[]);goalies.get(r.gameId).push(r);}
 }
 for(const role of Object.keys(fields))for(const stat of fields[role])results[role+':'+stat]={players:0,ready:0,withheld:0,contrasts:0,conflicts:0,directReady:0,unifiedReady:0,unifiedWithheld:0,matchedFrequencies:0,frequencyWithheld:0};
 for(const history of groups.values()){
  history.sort((a,b)=>a.date.localeCompare(b.date)||String(a.gameId).localeCompare(String(b.gameId)));
  const target=history.at(-1),prior=history.filter(r=>r.date<target.date);
  const last=prior.at(-1);if(!last)continue;
  const own=target.role==='GOALIE'?prior.filter(r=>r.goalieRole===last.goalieRole):prior;
  const context=[...new Set(own.map(r=>r.gameId))].flatMap(id=>goalies.get(id)||[]);
  assert.ok(own.every(r=>r.date<target.date));
  for(const stat of fields[target.role]){
   const b=results[target.role+':'+stat];
   const s=gameScript(own,context,{role:target.role,stat,asOf:target.date,opponent:target.opp});
   const q=playerImpact(s);
   const summary=scenarioSummary({gameScript:s},{role:target.role,stat,line:1.5,opponent:target.opp});
   const u=summary.unifiedEvidence;
   assert.deepEqual(summary.playerImpact,q);
   assert.equal(u.productionEnabled,false);
   assert.equal(u.independentEvidence,false);
   assert.equal(u.predictiveProbability,null);
   assert.equal(u.predictiveRange,null);
   assert.equal(u.adjustment,null);
   assert.equal(u.liveAdjustmentEnabled,false);
   assert.equal(summary.liveContext.sourceAuthenticated,false);
   assert.equal(summary.liveContext.adjustmentEnabled,false);
   assert.ok(u.flags.includes('SHARED_HISTORICAL_EVIDENCE'));
   const eligible=q.cases.filter(c=>c.status==='OBSERVED_ASSOCIATION');
   assert.equal(u.cases.length,eligible.length);
   assert.equal(u.directOpponentImpactAvailable,q.direct.some(c=>c.status==='OBSERVED_ASSOCIATION'));
   assert.equal(u.flags.includes('DIRECT_OPPONENT_IMPACT_WITHHELD'),!u.directOpponentImpactAvailable);
   assert.equal(u.flags.includes('USAGE_EFFICIENCY_OPPOSE'),eligible.some(c=>c.conflict));
   assert.equal(u.sections.length,13);
   assert.equal(new Set(u.sections.map(v=>v.key)).size,13);
   assert.ok(u.sections.every(v=>v.source==='researchSummary.'+v.key));
   assert.deepEqual(JSON.parse(JSON.stringify(u)),u);
   b.unifiedReady+=Number(eligible.length>0);b.unifiedWithheld+=Number(eligible.length===0);
   for(const [i,c] of u.cases.entries()){
    const e=eligible[i];
    assert.equal(c.axis,e.axis);assert.equal(c.level,e.level);
    for(const k of ['matchedGames','comparisonGames','usageContribution','efficiencyContribution','productionDelta','conflict'])assert.equal(c[k],e[k]);
    assert.equal(c.predictiveProbability,null);
    if(c.historicalFrequency!==null){
     assert.ok(c.historicalFrequency>=0&&c.historicalFrequency<=1);
     assert.ok(Math.abs(c.historicalFrequency-c.matchedGames/(c.matchedGames+c.comparisonGames))<1e-12);
     b.matchedFrequencies++;
    }else b.frequencyWithheld++;
   }
   b.players++;b.ready+=Number(q.status==='DESCRIPTIVE_PLAYER_IMPACT');b.withheld+=Number(q.status!=='DESCRIPTIVE_PLAYER_IMPACT');
   assert.equal(q.productionEnabled,false);assert.equal(q.predictiveProbability,null);assert.equal(q.adjustment,null);
   for(const c of [...q.cases,...q.direct]){
    if(c.status==='OBSERVED_ASSOCIATION'){
     assert.ok(c.matchedGames>=5&&c.comparisonGames>=5);
     assert.ok(Math.abs(c.usageContribution+c.efficiencyContribution-c.productionDelta)<1e-8);
     assert.equal(c.conflict,c.usageContribution*c.efficiencyContribution<0);
    }else{assert.equal(c.usageContribution,null);assert.equal(c.efficiencyContribution,null);}
   }
   b.contrasts+=q.cases.filter(c=>c.status==='OBSERVED_ASSOCIATION').length;
   b.conflicts+=q.cases.filter(c=>c.conflict===true).length;
   b.directReady+=Number(q.direct.some(c=>c.status==='OBSERVED_ASSOCIATION'));
  }
 }
 return {unifiedStatus:'UNIFIED_EVIDENCE_INTEGRITY_AUDIT',status:'DESCRIPTIVE_PLAYER_IMPACT_INTEGRITY_AUDIT',results,productionEnabled:false,calibrated:false,limitations:['Latest observed appearance per player-role used as cutoff; not an out-of-sample prediction evaluation.','Opponent identity is retrospective schedule proxy.','No causal interpretation.']};
}
module.exports={audit};
