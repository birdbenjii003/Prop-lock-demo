'use strict';
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
function matchup(rows,stat,line,opponent){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
 const last=a.at(-1);let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=last?a.slice(start):[];
 const same=r=>opponent!=null&&r.opp===String(opponent);
 function summary(b){
  const seconds=b.reduce((s,r)=>s+r.seconds,0),total=b.reduce((s,r)=>s+r.stats[stat],0);
  return {games:b.length,average:mean(b.map(r=>r.stats[stat])),minutes:mean(b.map(r=>r.seconds/60)),per60:seconds>0?total*3600/seconds:null,above:b.filter(r=>r.stats[stat]>line).length,below:b.filter(r=>r.stats[stat]<line).length,push:b.filter(r=>r.stats[stat]===line).length};
 }
 const all=summary(a.filter(same)),h2h=summary(current.filter(same)),other=summary(current.filter(r=>!same(r)));
 const enough=opponent!=null&&h2h.games>=5&&other.games>=5;
 const recent=current.slice(-5),workload=mean(recent.map(r=>r.seconds));
 const comparable=summary(recent.length>=5?current.filter(r=>same(r)&&Math.abs(r.seconds-workload)<=workload*.2):[]);
 // Matchup influence grows with recency- and workload-adjusted evidence.
 const matched=current.filter(same);
 const weights=matched.map(r=>2**(-Math.max(0,(Date.parse(last.date)-Date.parse(r.date))/86400000)/90)*(workload>0&&Math.abs(r.seconds-workload)<=workload*.2?1:.5));
 const effectiveGames=weights.reduce((s,w)=>s+w,0);
 const adaptiveEligible=opponent!=null&&recent.length>=5&&other.games>=5&&effectiveGames>0;
 const weightedAverage=effectiveGames>0?matched.reduce((s,r,i)=>s+r.stats[stat]*weights[i],0)/effectiveGames:null;
 const influence=adaptiveEligible?effectiveGames/(effectiveGames+10):0;
 const adaptive={status:adaptiveEligible?'EXPERIMENTAL_ONLY':'INSUFFICIENT_EVIDENCE',effectiveGames,influence,weightedAverage,estimate:adaptiveEligible?(1-influence)*other.average+influence*weightedAverage:null,productionEnabled:false,assumptions:{halfLifeDays:90,shrinkageGames:10,nonComparableWorkloadMultiplier:.5}};
 const delta=enough?{minutes:h2h.minutes-other.minutes,production:h2h.average-other.average,per60:h2h.per60-other.per60}:null;
 const base=a.length>=5?mean(a.map(r=>r.stats[stat])):null;
 const estimate=enough&&base!==null?base+(h2h.average-other.average)*h2h.games/(h2h.games+10):null;
 return {status:opponent==null?'OPPONENT_UNAVAILABLE':enough?'OBSERVED_MATCHUP':'INSUFFICIENT_MATCHUP_HISTORY',evidenceLevel:h2h.games===0?'UNAVAILABLE':enough?'MEETS_DESCRIPTIVE_GATE':'LIMITED',adaptive,allRoleHistory:all,currentRoleMatchup:h2h,currentRoleOtherOpponents:other,comparableWorkload:comparable,delta,conflict:enough&&(h2h.average-line)*(other.average-line)<0,experimentalEstimate:estimate===null?null:Math.max(0,estimate),productionEnabled:false,assumptions:{minimumGamesPerGroup:5,shrinkageGames:10,workloadTolerance:.2},limitations:['Observed opponent association is not causal.','Role and workload are historical, not confirmed upcoming usage.','Thresholds and adjustment are experimental.']};
}
module.exports={matchup};
