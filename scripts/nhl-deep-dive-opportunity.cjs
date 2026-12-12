'use strict';
// Descriptive exposure and conversion; never infer shot quality from box scores.
const count=v=>Number.isSafeInteger(v)&&v>=0;
function opportunity(rows,{opponent=null}={}){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
 const last=a.at(-1);let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=last?a.slice(start):[],role=last?.role??null;
 function summarize(b){
  const shotKey=role==='SKATER'?'shots':'shotsAgainst',successKey=role==='SKATER'?'goals':'saves';
  const eligible=b.filter(r=>r.role===role&&['SKATER','GOALIE'].includes(role)&&count(r.stats?.[shotKey])&&count(r.stats?.[successKey])&&r.stats[successKey]<=r.stats[shotKey]);
  const shots=eligible.reduce((s,r)=>s+r.stats[shotKey],0),success=eligible.reduce((s,r)=>s+r.stats[successKey],0),seconds=eligible.reduce((s,r)=>s+r.seconds,0);
  const minShots=role==='GOALIE'?50:20;
  const pp=role==='SKATER'?b.filter(r=>count(r.powerPlaySeconds)&&r.powerPlaySeconds<=r.seconds):[];
  const ppSeconds=pp.reduce((s,r)=>s+r.powerPlaySeconds,0),ppExposure=pp.reduce((s,r)=>s+r.seconds,0);
  return {games:b.length,eligibleGames:eligible.length,shotOpportunities:eligible.length?shots:null,successfulConversions:eligible.length?success:null,shotsPer60:eligible.length>=5&&seconds>0?shots*3600/seconds:null,conversionRate:eligible.length>=5&&shots>=minShots?success/shots:null,conversionStatus:eligible.length>=5&&shots>=minShots?'OBSERVED':'INSUFFICIENT_EVIDENCE',powerPlay:{games:pp.length,coverage:b.length?pp.length/b.length:null,averageMinutes:pp.length>=5?ppSeconds/60/pp.length:null,iceTimeShare:pp.length>=5&&ppExposure>0?ppSeconds/ppExposure:null}};
 }
 const recent=summarize(current.slice(-5)),previous=summarize(current.slice(-10,-5));
 return {role,status:current.length>=5?'DESCRIPTIVE_ONLY':'INSUFFICIENT_CURRENT_ROLE',current:summarize(current),recent,previous,opponent:summarize(opponent===null?[]:current.filter(r=>r.opp===String(opponent))),conversionChange:recent.conversionRate!==null&&previous.conversionRate!==null?recent.conversionRate-previous.conversionRate:null,quality:{status:'UNAVAILABLE',missing:role==='GOALIE'?['SHOT_LOCATION','SHOT_DANGER','EXPECTED_GOALS_AGAINST']:['SHOT_LOCATION','SHOT_DANGER','EXPECTED_GOALS','LINE_ASSIGNMENTS']},projectionEnabled:false,limitations:['Shots on goal are observed outcomes, not all attempts.','Power-play exposure is a context proxy, not measured shot quality.','Conversion changes are descriptive, not evidence of sustainable skill changes.','Minimum five games and 20 skater or 50 goalie shots are provisional thresholds.']};
}
module.exports={opportunity};
