'use strict';
// Preserve provenance and distinguish observed evidence from hypothetical references.
function unified(q){
 const base={version:'nhl-scenario-unified-v1',productionEnabled:false,independentEvidence:false,predictiveProbability:null,adjustment:null,predictiveRange:null};
 const sections=['workload','environment','personnel','opponentEnvironment','gameEnvironment','personnelImpact','redistribution','gameScript','scenarioLikelihood','playerImpact','interactions','conflicts','liveContext'].map(key=>({key,status:q[key]?.status??'UNAVAILABLE',source:'researchSummary.'+key}));
 const blocked=['GOALIE_ROLE_REQUIRED','LINE_UNAVAILABLE'].includes(q.status);
 const impacts=q.playerImpact?.cases??[],direct=q.playerImpact?.direct??[];
 const frequencies=q.scenarioLikelihood?.overall??[];
 const frequencyReady=q.scenarioLikelihood?.status==='HISTORICAL_FREQUENCIES_ONLY';
 const cases=blocked?[]:impacts.filter(c=>c.status==='OBSERVED_ASSOCIATION').map(c=>{
  const axis=frequencies.find(a=>a.axis===c.axis),level=axis?.levels.find(l=>l.level===c.level);
  const frequency=frequencyReady&&axis?.status==='HISTORICAL_ONLY'&&level?.games===c.matchedGames&&axis.games===c.matchedGames+c.comparisonGames&&Number.isFinite(level.frequency)?level.frequency:null;
  return {axis:c.axis,level:c.level,matchedGames:c.matchedGames,comparisonGames:c.comparisonGames,historicalFrequency:frequency,usageContribution:c.usageContribution,efficiencyContribution:c.efficiencyContribution,productionDelta:c.productionDelta,conflict:c.conflict,kind:'OBSERVED_ASSOCIATION',predictiveProbability:null};
 });
 const flags=new Set(q.warnings??[]);
 if(cases.some(c=>c.conflict))flags.add('USAGE_EFFICIENCY_OPPOSE');
 if(!direct.some(c=>c.status==='OBSERVED_ASSOCIATION'))flags.add('DIRECT_OPPONENT_IMPACT_WITHHELD');
 flags.add('ADAPTIVE_TEAM_MODEL_EXPERIMENTAL_ONLY');
 return {...base,status:blocked?q.status:cases.length?'DESCRIPTIVE_PLAYER_SCENARIOS_AVAILABLE':'PLAYER_IMPACT_WITHHELD',sections,cases,flags:[...flags],directOpponentImpactAvailable:!blocked&&direct.some(c=>c.status==='OBSERVED_ASSOCIATION'),liveAdjustmentEnabled:false,limitations:['Historical frequencies are not upcoming game probabilities.','Scenario axes overlap and share player evidence.','No combined scoring, causal attribution or production forecast.']};
}
module.exports={unified};
