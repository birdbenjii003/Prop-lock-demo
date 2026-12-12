'use strict';
// Historical exposure only: no inferred upcoming role, no calibrated forecast.
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function usage(rows,{stat,opponent=null}={}){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
 const summarize=b=>{
  const seconds=b.reduce((s,r)=>s+r.seconds,0),total=b.reduce((s,r)=>s+r.stats[stat],0);
  const minutes=mean(b.map(r=>r.seconds/60));
  const pp=b.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
  return {games:b.length,averageMinutes:minutes,productionAverage:mean(b.map(r=>r.stats[stat])),productionPer60:seconds?3600*total/seconds:null,minutesStdDev:minutes===null?null:Math.sqrt(mean(b.map(r=>(r.seconds/60-minutes)**2))),powerPlayGames:pp.length,powerPlayAverageMinutes:pp.length>=5?mean(pp.map(r=>r.powerPlaySeconds/60)):null};
 };
 const last=a.at(-1);let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=last?a.slice(start):[],recent=current.slice(-5),previous=current.slice(-10,-5);
 const all=summarize(a),currentRole=summarize(current),recentRole=summarize(recent),previousRole=summarize(previous);
 const h2h=opponent===null?[]:current.filter(r=>r.opp===String(opponent));
 const comparable=recent.length>=5?current.filter(r=>Math.abs(r.seconds/60-recentRole.averageMinutes)<=recentRole.averageMinutes*.2):[];
 const change=recent.length>=5&&previous.length>=5?(recentRole.averageMinutes-previousRole.averageMinutes)/previousRole.averageMinutes:null;
 return {status:current.length>=5?'OBSERVED_USAGE':'INSUFFICIENT_CURRENT_ROLE',all,currentRole,recentRole,previousRole,opponentUsage:summarize(h2h),comparableWorkload:summarize(comparable),roleBoundaryDetected:current.length<a.length,usageChange:change,trend:change===null?'INSUFFICIENT_EVIDENCE':change>=.2?'INCREASING':change<=-.2?'DECREASING':'STABLE_WITHIN_THRESHOLD',thresholds:{minimumGames:5,workloadTolerance:.2,trendThreshold:.2},projectionEnabled:false,limitations:['Observed ice time is exposure, not verified opportunity quality.','Role boundary uses observed team, position and goalie role only.','Comparable workload is retrospective, not a forecast.','Thresholds are descriptive and not calibrated.']};
}
module.exports={usage};
