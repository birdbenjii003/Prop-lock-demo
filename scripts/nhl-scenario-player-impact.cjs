'use strict';
function playerImpact(script){
 const base={version:'nhl-scenario-player-impact-v1',productionEnabled:false,adjustment:null,predictiveProbability:null,independentEvidence:false};
 const n=script?.acceptedGames,w=script?.windowGames;
 if(script?.status!=='DESCRIPTIVE_GAME_OUTCOME_ENVIRONMENT'||!Number.isInteger(n)||!Number.isInteger(w)||w<n||n<10||script.rejectedGames!==w-n||n/w<0.8)return {...base,status:'WITHHELD',cases:[],direct:[]};
 function analyze(cases,total){
  if(!Array.isArray(cases))return [];
  return cases.map(c=>{
   const a=c.matched,b=c.other;
   const out={axis:c.axis,level:c.level,matchedGames:a?.games??null,comparisonGames:b?.games??null,status:'WITHHELD',usageContribution:null,efficiencyContribution:null,productionDelta:null,conflict:null};
   if(!Number.isInteger(a?.games)||!Number.isInteger(b?.games)||a.games<5||b.games<5||a.games+b.games!==total)return out;
   const m=a.minutes,k=b.minutes,p=a.per60,q=b.per60;
   if(![m,k,p,q,a.production?.mean,b.production?.mean].every(Number.isFinite)||m<=0||k<=0||p<0||q<0)return out;
   if(Math.abs(m*p/60-a.production.mean)>1e-8||Math.abs(k*q/60-b.production.mean)>1e-8)return out;
   const normalizeZero=v=>v===0?0:v;
   const usage=normalizeZero((m-k)*(p+q)/120),efficiency=normalizeZero((p-q)*(m+k)/120);
   return {...out,status:'OBSERVED_ASSOCIATION',matchedMinutes:m,comparisonMinutes:k,matchedPer60:p,comparisonPer60:q,usageContribution:usage,efficiencyContribution:efficiency,productionDelta:normalizeZero(a.production.mean-b.production.mean),conflict:usage*efficiency<0};
  });
 }
 const cases=analyze(script.cases,n);
 const d=script.directCoverage;
 const directReady=Number.isInteger(d?.windowGames)&&Number.isInteger(d?.acceptedGames)&&d.acceptedGames>=10&&d.windowGames>=d.acceptedGames&&d.windowGames<=w&&d.acceptedGames<=n&&d.windowGames-d.acceptedGames<=w-n&&d.acceptedGames/d.windowGames>=0.8;
 const direct=directReady?analyze(script.direct,d.acceptedGames):[];
 return {...base,status:cases.some(c=>c.status==='OBSERVED_ASSOCIATION')?'DESCRIPTIVE_PLAYER_IMPACT':'WITHHELD',cases,direct,directCoverage:d??null,limitations:['Symmetric arithmetic decomposition, not causal impact.','Outcome-conditioned groups share historical evidence; not pregame forecasts.','Direct opponent comparisons require their own coverage and sample gates.','Provisional five games per group and 80% overall coverage.']};
}
module.exports={playerImpact};
