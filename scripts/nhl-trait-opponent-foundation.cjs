'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Mandatory opponent identity and prop-specific evidence, separate from strict peer matching.
function opponentFoundation(rows,{role,stat,line,opponent,asOf,playerKey,position,goalieRole}){
 const base={opponent:opponent??null,role,stat,productionEnabled:false,adjustment:null,probability:null,independentEvidence:false};
 const empty=status=>({...base,status,all:null,recent:null,leagueOther:null,contrast:null,teamGame:null});
 if(!opponent)return empty('OPPONENT_REQUIRED');
 if(!fields[role]?.includes(stat)||!/^\d{4}-\d{2}-\d{2}$/.test(asOf))return empty('INVALID_INPUT');
 if(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 const prior=rows.filter(r=>r.date<asOf&&r.role===role);
 if(new Set(prior.map(r=>r.playerKey+':'+r.gameId)).size!==prior.length)return empty('HISTORY_CONFLICT');
 const a=prior.filter(r=>r.playerKey!==playerKey&&(role==='SKATER'?r.position===position:r.goalieRole===goalieRole));
 const target=a.filter(r=>r.opp===opponent),other=a.filter(r=>r.opp!==opponent);
 const ready=b=>b.length>=15&&new Set(b.map(r=>r.gameId)).size>=5&&new Set(b.map(r=>r.playerKey)).size>=5;
 function sample(b){
  const values=b.map(r=>r.stats[stat]),ok=ready(b),seconds=b.reduce((s,r)=>s+r.seconds,0);
  return {appearances:b.length,games:new Set(b.map(r=>r.gameId)).size,players:new Set(b.map(r=>r.playerKey)).size,status:ok?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ok?describe(values):null,per60:ok&&seconds>0?values.reduce((s,v)=>s+v,0)*3600/seconds:null,lineComparison:ok&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 const dates=[...new Set(target.map(r=>r.date))].sort().slice(-10);
 const all=sample(target),recent=sample(target.filter(r=>dates.includes(r.date))),leagueOther=sample(other);
 const contrast=all.production&&leagueOther.production?{meanDelta:all.production.mean-leagueOther.production.mean,per60Delta:all.per60-leagueOther.per60,percentDifference:leagueOther.production.mean>0?(all.production.mean/leagueOther.production.mean-1)*100:null,kind:'UNADJUSTED_ROLE_COMPARISON'}:null;
 // Aggregate only observed accepted opposing appearances. Partial games are not full team totals.
 const byGame=new Map();
 for(const r of prior.filter(r=>r.opp===opponent)){
  const b=byGame.get(r.gameId)??[];b.push(r);byGame.set(r.gameId,b);
 }
 const totals=[...byGame.values()].map(b=>b.reduce((s,r)=>s+r.stats[stat],0));
 const teamGame={games:totals.length,production:totals.length>=5?describe(totals):null,kind:'OBSERVED_ACCEPTED_OPPOSING_ROLE_TOTALS',completeTeamTotalsVerified:false,includesTargetPlayerHistory:true};
 return {...base,status:all.production?'OPPONENT_EVIDENCE_AVAILABLE':teamGame.production?'TEAM_CONTEXT_ONLY':'INSUFFICIENT_OPPONENT_EVIDENCE',all,recent,leagueOther,contrast,teamGame,limitations:['All available prior cached history, not verified full season.','League comparison excludes the target opponent and target player; not schedule-adjusted.','Team-game totals may omit quarantined records and are not verified official totals.','Goalie production reflects opposing offense and observed goalie workload, not a defensive metric.','No causal or predictive adjustment.']};
}
module.exports={opponentFoundation};
