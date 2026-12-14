'use strict';
// Alternative descriptive summaries on identical matched appearances, not fitted predictions.
function adaptiveWeighting(matchup,{asOf,line}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedWeights:false};
 const a=matchup?.matches??[],players=new Set(a.map(r=>r.playerKey)).size,games=new Set(a.map(r=>r.gameId)).size;
 const coverage={appearances:a.length,players,games};
 const empty=status=>({...base,status,coverage,methods:null});
 if(a.length<15||players<5||games<5)return empty('INSUFFICIENT_MATCHUP_SAMPLE');
 const cutoff=Date.parse(asOf);
 if(!Number.isFinite(cutoff)||new Set(a.map(r=>r.playerKey+':'+r.gameId)).size!==a.length||a.some(r=>!Number.isFinite(Date.parse(r.date))||Date.parse(r.date)>=cutoff||!Number.isFinite(r.value)||r.value<0||!Number.isFinite(r.baseline)||r.baseline<0||!Number.isFinite(r.distance)||r.distance<0||r.distance>1||!Number.isInteger(r.priorGames)||r.priorGames<5||r.priorGames>10||!['ALL_SELECTED_METRICS','PARTIAL_PROFILE'].includes(r.evidenceLevel)))return empty('INVALID_MATCHUP_EVIDENCE');
 const counts=new Map(),gameCounts=new Map();
 for(const r of a){counts.set(r.playerKey,(counts.get(r.playerKey)||0)+1);gameCounts.set(r.gameId,(gameCounts.get(r.gameId)||0)+1);}
 const similarity=r=>1/(1+r.distance);
 const recency=r=>Math.pow(.5,(cutoff-Date.parse(r.date))/86400000/90);
 const quality=r=>(r.evidenceLevel==='PARTIAL_PROFILE'?.5:1)*r.priorGames/10;
 function summarize(fn){
  const weights=a.map(fn),total=weights.reduce((s,w)=>s+w,0);
  if(!(total>0))return null;
  const avg=f=>a.reduce((s,r,i)=>s+weights[i]*f(r),0)/total;
  const byPlayer=new Map(),byGame=new Map();
  a.forEach((r,i)=>{byPlayer.set(r.playerKey,(byPlayer.get(r.playerKey)||0)+weights[i]);byGame.set(r.gameId,(byGame.get(r.gameId)||0)+weights[i]);});
  const effective=w=>total*total/w.reduce((s,v)=>s+v*v,0);
  const effectiveAppearances=effective(weights),effectivePlayers=effective([...byPlayer.values()]),effectiveGames=effective([...byGame.values()]);
  const ready=effectiveAppearances>=10&&effectivePlayers>=3&&effectiveGames>=3;
  return {status:ready?'DESCRIPTIVE_WEIGHTED_REFERENCE':'CONCENTRATED_WEIGHT',effectiveAppearances,effectivePlayers,effectiveGames,maxPlayerShare:Math.max(...byPlayer.values())/total,maxGameShare:Math.max(...byGame.values())/total,mean:ready?avg(r=>r.value):null,meanBaseline:ready?avg(r=>r.baseline):null,meanDelta:ready?avg(r=>r.value-r.baseline):null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:avg(r=>Number(r.value>line)),below:avg(r=>Number(r.value<line)),push:avg(r=>Number(r.value===line)),kind:'WEIGHTED_HISTORICAL_FREQUENCY'}:null};
 }
 const methods={equal:summarize(()=>1),similarity:summarize(similarity),recency:summarize(recency),combined:summarize(r=>similarity(r)*recency(r)*quality(r)),balanced:summarize(r=>similarity(r)*recency(r)*quality(r)/Math.sqrt(counts.get(r.playerKey)*gameCounts.get(r.gameId)))};
 return {...base,status:'EXPLORATORY_WEIGHTING_COMPARISON',coverage,methods,parameters:{recencyHalfLifeDays:90,partialProfileMultiplier:.5,minimumEffectiveAppearances:10,minimumEffectivePlayers:3,minimumEffectiveGames:3},limitations:['All methods reuse identical historical appearances.','Effective counts measure weight concentration, not independent observations.','Weights and thresholds are provisional; no method is selected for production.','Weighted historical frequencies are not future probabilities.']};
}
module.exports={adaptiveWeighting};
