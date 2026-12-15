'use strict';
const {opponentEnvironment}=require('./nhl-scenario-opponent-environment.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Two-sided historical environment references; not forecasts or independent samples.
function gameEnvironment(rows,{team,opponent,asOf,requestedVenue=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,upcomingVerified:false};
 const missing=['VERIFIED_UPCOMING_VENUE','COMPLETE_TEAM_SCHEDULE','VERIFIED_TRAVEL','VERIFIED_LOCAL_START_TIME','VERIFIED_WEATHER','MEASURED_PACE','LIVE_GAME_STATE'];
 const empty=status=>({...base,status,team:null,opponent:null,reference:null,missing});
 if(!team||!opponent||team===opponent)return empty('MATCHUP_UNAVAILABLE');
 if(typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf||![null,'home','away'].includes(requestedVenue))return empty('INVALID_INPUT');
 const own=opponentEnvironment(rows,{opponent:team,asOf}),other=opponentEnvironment(rows,{opponent,asOf});
 const opposite=requestedVenue==='home'?'away':requestedVenue==='away'?'home':null;
 const windows=[['all',own.all,other.all],['recent',own.recent,other.recent],...(requestedVenue?[['requestedVenue',own[requestedVenue],other[opposite]]]:[])];
 const references=windows.map(([id,a,b])=>{
  const x=a?.distribution,y=b?.distribution;
  const pair=(m,n)=>x&&y?{ownReference:x[m].mean,opponentReference:y[n].mean,midpoint:(x[m].mean+y[n].mean)/2,span:[Math.min(x[m].mean,y[n].mean),Math.max(x[m].mean,y[n].mean)]}:null;
  return {id,teamGames:a?.games??0,opponentGames:b?.games??0,status:x&&y?'DESCRIPTIVE_TWO_SIDED_REFERENCE':'INSUFFICIENT_TEAM_GAMES',teamShots:pair('shotsGenerated','shotsAllowed'),opponentShots:pair('shotsAllowed','shotsGenerated'),combinedShots:pair('combinedShots','combinedShots'),teamGoals:pair('goalsGenerated','goalsAllowed'),opponentGoals:pair('goalsAllowed','goalsGenerated')};
 });
 return {...base,status:references[0].teamShots?'DESCRIPTIVE_GAME_ENVIRONMENT':'INSUFFICIENT_GAME_ENVIRONMENT',team:{id:team,status:own.status,games:own.games,rejectedGames:own.rejectedGames},opponent:{id:opponent,status:other.status,games:other.games,rejectedGames:other.rejectedGames},requestedVenue,references,missing,limitations:['Shot and goal counts are goalie-facing proxies and exclude empty-net events.','Midpoints are unweighted descriptive references, not expected values or calibrated forecasts.','Team and opponent samples may share head-to-head games; do not treat as independent.','Requested venue is hypothetical, not authenticated upcoming context.','Historical volume does not measure possession pace, travel, weather or game script.']};
}
module.exports={gameEnvironment};
