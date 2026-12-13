'use strict';
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Exact descriptive decomposition; the counterfactual is arithmetic, not causal.
function productionDrivers(matchup,{role,stat,line}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,causalEffectVerified:false};
 const a=matchup?.matches??[];
 const players=new Set(a.map(r=>r.playerKey)).size,games=new Set(a.map(r=>r.gameId)).size;
 const coverage={appearances:a.length,players,games};
 if(a.length<15||players<5||games<5)return {...base,status:'INSUFFICIENT_MATCHUP_SAMPLE',coverage,production:null,conversion:null};
 if(new Set(a.map(r=>r.playerKey+':'+r.gameId)).size!==a.length||a.some(r=>![r.value,r.minutes,r.baseline,r.priorMetrics?.minutes,r.priorMetrics?.propRate].every(v=>Number.isFinite(v)&&v>=0)||r.minutes<=0||r.priorMetrics.minutes<=0))return {...base,status:'INVALID_MATCHUP_EVIDENCE',coverage,production:null,conversion:null};
 const mean=f=>a.reduce((s,r)=>s+f(r),0)/a.length;
 const baseline=mean(r=>r.baseline),observed=mean(r=>r.value);
 const atPriorRate=mean(r=>r.priorMetrics.propRate*r.minutes/60);
 const workloadDelta=atPriorRate-baseline,rateDelta=observed-atPriorRate,totalDelta=observed-baseline;
 const direction=v=>Math.abs(v)<1e-9?'UNCHANGED':v>0?'HIGHER':'LOWER';
 const production={baseline,observed,totalDelta,percentChange:baseline>0?totalDelta/baseline*100:null,atPriorRate,workloadDelta,rateDelta,direction:direction(totalDelta),workloadDirection:direction(workloadDelta),rateDirection:direction(rateDelta),priorMinutes:mean(r=>r.priorMetrics.minutes),observedMinutes:mean(r=>r.minutes),priorPer60:mean(r=>r.priorMetrics.propRate),observedPer60:mean(r=>r.value*60/r.minutes),individualDeltas:describe(a.map(r=>r.value-r.baseline)),lineComparison:Number.isFinite(line)&&line>=0?{above:a.filter(r=>r.value>line).length,below:a.filter(r=>r.value<line).length,push:a.filter(r=>r.value===line).length}:null};
 const b=a.filter(r=>Number.isFinite(r.priorMetrics.efficiency)&&r.priorMetrics.efficiency>=0&&r.priorMetrics.efficiency<=1&&Number.isFinite(r.priorMetrics.shotRate)&&r.priorMetrics.shotRate>=0&&Number.isInteger(r.observedShots)&&r.observedShots>=0&&Number.isInteger(r.observedConverted)&&r.observedConverted>=0&&r.observedConverted<=r.observedShots);
 const conversionCoverage={appearances:b.length,players:new Set(b.map(r=>r.playerKey)).size,games:new Set(b.map(r=>r.gameId)).size,shots:b.reduce((s,r)=>s+r.observedShots,0)};
 let conversion=null;
 if(b.length>=15&&conversionCoverage.players>=5&&conversionCoverage.games>=5&&conversionCoverage.shots>=(role==='SKATER'?20:50)){
  const sum=f=>b.reduce((s,r)=>s+f(r),0),priorExpected=sum(r=>r.priorMetrics.shotRate*r.priorMetrics.minutes/60),actualShots=conversionCoverage.shots;
  const actualConverted=sum(r=>r.observedConverted),atPriorEfficiency=sum(r=>r.observedShots*r.priorMetrics.efficiency);
  const priorConverted=sum(r=>r.priorMetrics.shotRate*r.priorMetrics.minutes/60*r.priorMetrics.efficiency);
  conversion={metric:role==='SKATER'?'SHOOTING_FRACTION':'SAVE_FRACTION',priorShotVolume:priorExpected/b.length,observedShotVolume:actualShots/b.length,priorEfficiencyAtObservedShotMix:atPriorEfficiency/actualShots,observedEfficiency:actualConverted/actualShots,priorConvertedPerAppearance:priorConverted/b.length,observedConvertedPerAppearance:actualConverted/b.length,shotVolumeDelta:(atPriorEfficiency-priorConverted)/b.length,conversionDelta:(actualConverted-atPriorEfficiency)/b.length,appliesDirectlyToProp:stat===(role==='SKATER'?'goals':'saves')};
 }
 return {...base,status:'DESCRIPTIVE_PRODUCTION_DRIVERS',coverage,production,conversionCoverage,conversion,limitations:['Workload and rate components sum to the observed production difference; they are arithmetic associations, not causal effects.','Conversion uses a gated subset with known prior efficiency and observed shot totals; it is not the full sample.','Shot volume is not shot quality, and conversion is not independent of shot mix.','Historical differences do not establish opponent defensive ability or future probabilities.']};
}
module.exports={productionDrivers};
