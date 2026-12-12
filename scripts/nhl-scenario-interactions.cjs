'use strict';
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Direct intersections of observed appearances; never add marginal effects.
function interactions(own,{stat,line,role,opponent,asOf,workload}){
 const a=[...own].filter(r=>r.date<asOf).sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId)),last=a.at(-1);
 let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const window=last?a.slice(start).slice(-20):[];
 const base={windowGames:window.length,productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,upcomingVerified:false};
 if(window.length<5)return {...base,status:'INSUFFICIENT_CURRENT_ROLE',cases:[]};
 const validLine=Number.isFinite(line)&&line>=0;
 const axes=[];
 axes.push({id:'VENUE',groups:[['HOME',r=>r.venueSide==='home'],['AWAY',r=>r.venueSide==='away']]});
 const median=workload?.minutes?.median;
 if(Number.isFinite(median))axes.push({id:'WORKLOAD',groups:[['AT_OR_BELOW_MEDIAN',r=>r.seconds/60<=median],['ABOVE_MEDIAN',r=>r.seconds/60>median]]});
 if(role==='SKATER'){
  const known=r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds;
  axes.push({id:'POWER_PLAY',groups:[['NO_EXPOSURE',r=>known(r)&&r.powerPlaySeconds===0],['EXPOSURE',r=>known(r)&&r.powerPlaySeconds>0]]});
 }
 if(opponent!=null)axes.push({id:'MATCHUP',groups:[['SAME_OPPONENT',r=>r.opp===opponent],['OTHER_OPPONENT',r=>r.opp!=null&&r.opp!==opponent]]});
 function summarize(b){
  const n=b.length,values=b.map(r=>r.stats[stat]),seconds=b.reduce((s,r)=>s+r.seconds,0);
  return {games:n,production:n>=5?describe(values):null,minutes:n>=5?seconds/60/n:null,per60:n>=5&&seconds>0?values.reduce((s,v)=>s+v,0)*3600/seconds:null,lineComparison:n>=5&&validLine?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 const baseline=summarize(window),cases=[];
 for(let i=0;i<axes.length;i++)for(let j=i+1;j<axes.length;j++){
  for(const [x,fx] of axes[i].groups)for(const [y,fy] of axes[j].groups){
   const sample=summarize(window.filter(r=>fx(r)&&fy(r)));
   const complement=summarize(window.filter(r=>(axes[i].groups.some(([,f])=>f(r))&&axes[j].groups.some(([,f])=>f(r)))&&!(fx(r)&&fy(r))));
   cases.push({conditions:[{axis:axes[i].id,value:x},{axis:axes[j].id,value:y}],status:sample.production?'OBSERVED_JOINT_SAMPLE':'INSUFFICIENT_JOINT_SAMPLE',sample,complement,contrast:sample.production&&complement.production?{production:sample.production.mean-complement.production.mean,minutes:sample.minutes-complement.minutes,per60:sample.per60-complement.per60,oppositeSides:validLine&&(sample.production.mean-line)*(complement.production.mean-line)<0}:null});
  }
 }
 return {...base,status:cases.some(c=>c.sample.production)?'DESCRIPTIVE_JOINT_CONDITIONS':'INSUFFICIENT_JOINT_SAMPLES',baseline,workloadMedian:Number.isFinite(median)?median:null,cases,limitations:['Pairwise intersections use actual shared appearances, not summed marginal effects.','Cases across axis pairs overlap; no independent votes or causal effects.','Observed workload and power-play exposure are not verified upcoming conditions.','Personnel injury effects and team shot-volume adjustments are withheld; no verified joint inputs.']};
}
module.exports={interactions};
