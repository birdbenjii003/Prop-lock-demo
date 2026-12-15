'use strict';
// Historical outcome frequencies only: never promote to pregame probabilities.
const axes={
 goalie_facing_goal_margin:['negative','close','positive'],
 goalie_facing_total_goals:['low','middle','high'],
 goalie_facing_shot_margin:['negative','balanced','positive'],
 goalie_facing_total_shots:['low','middle','high']
};
function scenarioLikelihood(script){
 const base={version:'nhl-scenario-likelihood-v1',productionEnabled:false,predictiveProbability:null,adjustment:null,independentEvidence:false};
 function summarize(cases,n){
  if(!Array.isArray(cases)||!Number.isInteger(n)||n<0||cases.length!==12)return null;
  return Object.entries(axes).map(([axis,levels])=>{
   const counts=levels.map(level=>{
    const matches=cases.filter(c=>c.axis===axis&&c.level===level);
    if(matches.length!==1)return null;
    const {matched,other}=matches[0];
    return Number.isInteger(matched?.games)&&matched.games>=0&&other?.games===n-matched.games?matched.games:null;
   });
   const valid=counts.every(x=>x!==null)&&counts.reduce((a,b)=>a+b,0)===n;
   return {axis,games:n,status:!valid?'CONFLICT':n<10?'INSUFFICIENT_SAMPLE':'HISTORICAL_ONLY',levels:levels.map((level,i)=>({level,games:valid?counts[i]:null,frequency:valid&&n>=10?counts[i]/n:null}))};
  });
 }
 const n=script?.acceptedGames,w=script?.windowGames;
 if(!Number.isInteger(n)||!Number.isInteger(w)||n<0||w<n||script.rejectedGames!==w-n)return {...base,status:'UNAVAILABLE',overall:null,direct:null};
 const coverage=w?n/w:0;
 const overall=summarize(script.cases,n);
 const directN=script.direct?.[0]?.matched?.games+script.direct?.[0]?.other?.games;
 const direct=Number.isInteger(directN)&&directN<=n?summarize(script.direct,directN):null;
 const ready=script.status==='DESCRIPTIVE_GAME_OUTCOME_ENVIRONMENT'&&coverage>=0.8&&n>=10&&overall?.every(a=>a.status==='HISTORICAL_ONLY');
 const suppress=a=>a?.map(x=>({...x,levels:x.levels.map(y=>({...y,frequency:null}))}))??null;
 return {...base,status:ready?'HISTORICAL_FREQUENCIES_ONLY':'WITHHELD',coverage,overall:ready?overall:suppress(overall),direct:ready?direct:suppress(direct),limitations:['Provisional minimum 10 games and 80% coverage; not calibrated.','Opponent subset shares the overall sample; not independent.','Axes overlap; never combine frequencies across axes.','No pregame likelihood without cutoff-safe validation.']};
}
module.exports={scenarioLikelihood};
