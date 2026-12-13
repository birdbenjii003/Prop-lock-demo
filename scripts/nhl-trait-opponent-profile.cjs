'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Compare observed production against the opponent with disjoint other-opponent appearances.
function opponentProfile(rows,{role,position,goalieRole,opponent,asOf,playerKey,stat,line}){
 const base={productionEnabled:false,adjustment:null,verifiedTacticalTraits:false,independentEvidence:false};
 if(!opponent)return {...base,status:'OPPONENT_UNAVAILABLE'};
 if(!fields[role]?.includes(stat)||(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole)))return {...base,status:'ROLE_UNAVAILABLE'};
 const a=rows.filter(r=>r.date<asOf&&r.role===role&&r.playerKey!==playerKey&&(role==='SKATER'?r.position===position:r.goalieRole===goalieRole));
 const keys=a.map(r=>r.playerKey+':'+r.gameId);
 if(new Set(keys).size!==keys.length)return {...base,status:'HISTORY_CONFLICT'};
 const target=a.filter(r=>r.opp===opponent),others=a.filter(r=>r.opp!==opponent);
 function summarize(b){
  const n=b.length,games=new Set(b.map(r=>r.gameId)).size,players=new Set(b.map(r=>r.playerKey)).size,ready=n>=15&&games>=5&&players>=5;
  const seconds=b.reduce((s,r)=>s+r.seconds,0),values=b.map(r=>r.stats[stat]);
  return {appearances:n,games,players,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ready?describe(values):null,minutes:ready?seconds/60/n:null,per60:ready&&seconds>0?values.reduce((s,v)=>s+v,0)*3600/seconds:null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 const against=summarize(target),other=summarize(others);
 const compare=(x,y)=>x.production&&y.production?{meanDelta:x.production.mean-y.production.mean,per60Delta:x.per60-y.per60,minutesDelta:x.minutes-y.minutes,kind:'UNADJUSTED_ROLE_COMPARISON'}:null;
 const recentDates=[...new Set(target.map(r=>r.date))].sort().slice(-10);
 const recent=summarize(target.filter(r=>recentDates.includes(r.date)));
 return {...base,status:against.production?'DESCRIPTIVE_OPPONENT_PROFILE':'INSUFFICIENT_SAMPLE',role,position:role==='SKATER'?position:null,goalieRole:role==='GOALIE'?goalieRole:null,stat,against,other,recent,venue:{home:summarize(target.filter(r=>r.venueSide==='home')),away:summarize(target.filter(r=>r.venueSide==='away'))},contrast:compare(against,other),limitations:['Observed opposing-player box scores are not verified tactical strengths or weaknesses.','Other-opponent comparison is unadjusted for player composition, schedule and usage.','Recent sample uses ten observed matchup dates, not a verified complete schedule.','No causal suppression or predictive adjustment.']};
}
module.exports={opponentProfile};
