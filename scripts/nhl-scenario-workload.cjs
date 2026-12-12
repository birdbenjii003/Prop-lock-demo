'use strict';
const {describe}=require('./nhl-deep-dive-distribution.cjs');
function workloadScenarios(rows,{stat,line,customMinutes=null}){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId)),last=a.at(-1);
 let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=last?a.slice(start):[],recent=current.slice(-10);
 const base={games:recent.length,currentRoleGames:current.length,roleBoundaryDetected:current.length<a.length,productionEnabled:false,probability:null,upcomingUsageVerified:false};
 if(recent.length<5)return {...base,status:'INSUFFICIENT_CURRENT_ROLE',cases:[]};
 const minutes=describe(recent.map(r=>r.seconds/60));
 const rate=recent.reduce((s,r)=>s+r.stats[stat],0)/recent.reduce((s,r)=>s+r.seconds/60,0);
 const assumptions=[['LOW_WORKLOAD',minutes.quantiles.q1],['TYPICAL_WORKLOAD',minutes.median],['HIGH_WORKLOAD',minutes.quantiles.q3]];
 if(Number.isFinite(customMinutes)&&customMinutes>=0&&customMinutes<=65)assumptions.push(['CUSTOM_WORKLOAD',customMinutes]);
 const cases=assumptions.map(([id,m])=>{
  const comparable=current.filter(r=>Math.abs(r.seconds/60-m)<=m*.2);
  const estimate=m*rate;
  return {id,minutes:m,estimate,kind:'HYPOTHETICAL_FIXED_RATE',lineRelation:Number.isFinite(line)&&line>=0?(estimate>line?'ABOVE':estimate<line?'BELOW':'AT_LINE'):null,comparableGames:comparable.length,comparableAverage:comparable.length>=5?comparable.reduce((s,r)=>s+r.stats[stat],0)/comparable.length:null};
 });
 return {...base,status:'HYPOTHETICAL_WORKLOAD_SCENARIOS',minutes,ratePerMinute:rate,cases,limitations:['Workload assumptions are observed quartiles or user input, not upcoming ice-time forecasts.','Constant production rate is a simplifying assumption.','Comparable workload is descriptive; samples can overlap.']};
}
module.exports={workloadScenarios};
