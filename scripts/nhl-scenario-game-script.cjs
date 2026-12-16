'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
function gameScript(own,rows,{role,stat,line,asOf,opponent=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,scoreStateVerified:false};
 const missing=['PLAY_BY_PLAY_SCORE_TIMELINE','PLAYER_SHIFT_TIMELINE','LIVE_SCORE_STATE','VERIFIED_FINAL_SCORE'];
 const empty=status=>({...base,status,cases:[],missing});
 if(!fields[role]?.includes(stat)||typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf)return empty('INVALID_INPUT');
 const history=own.filter(r=>r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)),last=history.at(-1);
 if(!last)return empty('INSUFFICIENT_HISTORY');
 if(new Set(history.map(r=>r.gameId)).size!==history.length||history.some(r=>r.playerKey!==last.playerKey||!Number.isFinite(r.stats?.[stat])||r.stats[stat]<0||!Number.isFinite(r.seconds)||r.seconds<=0))return empty('HISTORY_CONFLICT');
 let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const window=history.slice(start).slice(-40),lookup=new Map(window.map(r=>[r.gameId,r])),groups=new Map();
 for(const r of rows){
  if(r.role!=='GOALIE'||r.date>=asOf||!lookup.has(r.gameId))continue;
  const a=groups.get(r.gameId)??[];a.push(r);groups.set(r.gameId,a);
 }
 function side(a){
  if(!a.length||new Set(a.map(r=>r.playerKey)).size!==a.length||a.filter(r=>r.goalieRole==='STARTER').length!==1||a.some(r=>!['STARTER','RELIEVER'].includes(r.goalieRole)||!Number.isInteger(r.seconds)||r.seconds<=0||!['shotsAgainst','goalsAgainst','saves'].every(k=>Number.isInteger(r.stats?.[k])&&r.stats[k]>=0)||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst))return null;
  const seconds=a.reduce((s,r)=>s+r.seconds,0);
  if(seconds<3300||seconds>3900)return null;
  return {shots:a.reduce((s,r)=>s+r.stats.shotsAgainst,0),goals:a.reduce((s,r)=>s+r.stats.goalsAgainst,0)};
 }
 const accepted=[];
 for(const g of window){
  const a=groups.get(g.gameId)??[];
  if(a.some(r=>r.date!==g.date||!((r.team===g.team&&r.opp===g.opp)||(r.team===g.opp&&r.opp===g.team))))continue;
  const own=a.filter(r=>r.team===g.team),other=a.filter(r=>r.team===g.opp);
  if(new Set(a.map(r=>r.playerKey)).size!==a.length||!['home','away'].includes(g.venueSide)||own.some(r=>r.venueSide!==g.venueSide)||other.some(r=>r.venueSide!==(g.venueSide==='home'?'away':'home')))continue;
  const x=side(own),y=side(other);if(!x||!y)continue;
  accepted.push({g,goalMargin:y.goals-x.goals,totalGoals:x.goals+y.goals,shotMargin:y.shots-x.shots,totalShots:x.shots+y.shots});
 }
 const axes=[
  {id:'goalie_facing_goal_margin',levels:['negative','close','positive'],value:r=>r.goalMargin<=-2?'negative':r.goalMargin>=2?'positive':'close'},
  {id:'goalie_facing_total_goals',levels:['low','middle','high'],value:r=>r.totalGoals<=4?'low':r.totalGoals>=7?'high':'middle'},
  {id:'goalie_facing_shot_margin',levels:['negative','balanced','positive'],value:r=>r.shotMargin<=-10?'negative':r.shotMargin>=10?'positive':'balanced'},
  {id:'goalie_facing_total_shots',levels:['low','middle','high'],value:r=>r.totalShots<=50?'low':r.totalShots>=70?'high':'middle'}
 ];
 function sample(a){
  const n=a.length,values=a.map(r=>r.g.stats[stat]),seconds=a.reduce((s,r)=>s+r.g.seconds,0),ready=n>=5;
  return {games:n,production:ready?describe(values):null,minutes:ready?seconds/60/n:null,per60:ready?values.reduce((s,v)=>s+v,0)*3600/seconds:null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 function analyze(a){
  return axes.flatMap(axis=>axis.levels.map(level=>{
   const matched=sample(a.filter(r=>axis.value(r)===level)),other=sample(a.filter(r=>axis.value(r)!==level)),ready=matched.production&&other.production;
   return {axis:axis.id,level,matched,other,delta:ready?matched.production.mean-other.production.mean:null,minutesDelta:ready?matched.minutes-other.minutes:null,per60Delta:ready?matched.per60-other.per60:null};
  }));
 }
 const cases=analyze(accepted),direct=opponent===null?null:analyze(accepted.filter(r=>r.g.opp===opponent));
 const directCoverage=opponent===null?null:{windowGames:window.filter(r=>r.opp===opponent).length,acceptedGames:accepted.filter(r=>r.g.opp===opponent).length};
 return {...base,status:accepted.length>=5?'DESCRIPTIVE_GAME_OUTCOME_ENVIRONMENT':'INSUFFICIENT_GAME_ENVIRONMENT',windowGames:window.length,acceptedGames:accepted.length,rejectedGames:window.length-accepted.length,cases,direct,directCoverage,missing,limitations:['Goalie-facing counts exclude empty-net events and are not verified final scores.','Whole-game outcome and shot-volume groups do not show leading, trailing, tied time or score-state exposure.','Thresholds are provisional descriptive bins, not calibrated.','Historical outcome-conditioned observations cannot be used as pregame predictions without independent validation.']};
}
module.exports={gameScript};
