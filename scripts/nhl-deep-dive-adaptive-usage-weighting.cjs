'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const same=(a,b)=>['team','position','goalieRole','role'].every(k=>a[k]===b[k]);
function adaptiveUsageWeighting(rows,{stat,asOf=null}={}){
 const base={version:'nhl-adaptive-usage-weighting-v1',productionEnabled:false,independentEvidence:false,selectedModel:null};
 const empty=status=>({...base,status,estimates:null,evidence:null});
 if(!Array.isArray(rows)||!rows.length)return empty('INSUFFICIENT_HISTORY');
 if(asOf!==null&&(typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf))return empty('INVALID_CUTOFF');
 const a=rows.filter(r=>r&& (asOf===null||r.date<asOf)).sort((x,y)=>String(x.date).localeCompare(String(y.date))||String(x.gameId).localeCompare(String(y.gameId)));
 if(!a.length)return empty('INSUFFICIENT_HISTORY');
 const last=a.at(-1);
 if(!fields[last.role]?.includes(stat)||a.some(r=>r.playerKey!==last.playerKey||r.role!==last.role||typeof r.date!=='string'||!Number.isFinite(Date.parse(r.date))||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!Number.isSafeInteger(r.stats?.[stat])||r.stats[stat]<0)||new Set(a.map(r=>String(r.gameId))).size!==a.length)return empty('HISTORY_CONFLICT');
 if(last.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(last.goalieRole))return empty('GOALIE_ROLE_REQUIRED');
 let start=a.length-1;while(start>0&&same(a[start-1],last))start--;
 const current=a.slice(start),recent=current.slice(-5),previous=current.slice(-10,-5);
 if(recent.length<5)return {...empty('INSUFFICIENT_CURRENT_ROLE'),evidence:{currentGames:current.length,allGames:a.length,roleBoundaryDetected:start>0}};
 const minutes=mean(recent.map(r=>r.seconds/60));
 const priorMinutes=previous.length===5?mean(previous.map(r=>r.seconds/60)):null;
 const change=priorMinutes===null?null:(minutes-priorMinutes)/priorMinutes;
 const unstable=change!==null&&Math.abs(change)>=.2;
 const halfLife=unstable?3:10;
 const weighted=(weights)=>{
  const sum=weights.reduce((s,w)=>s+w,0),squared=weights.reduce((s,w)=>s+w*w,0),effectiveGames=sum*sum/squared;
  const total=current.reduce((s,r,i)=>s+r.stats[stat]*weights[i],0),exposure=current.reduce((s,r,i)=>s+r.seconds*weights[i],0);
  return {effectiveGames,mean:effectiveGames>=4?total/sum:null,rateAtRecentUsage:effectiveGames>=4?total/exposure*minutes*60:null};
 };
 const recency=current.map((r,i)=>2**(-(current.length-1-i)/halfLife));
 const comparable=recency.map((w,i)=>w*(Math.abs(current[i].seconds/60-minutes)<=minutes*.2?1:.5));
 const adaptive=weighted(recency),workload=weighted(comparable);
 const baseline=mean(current.map(r=>r.stats[stat])),recentMean=mean(recent.map(r=>r.stats[stat]));
 return {...base,status:'EXPERIMENTAL_ONLY',estimates:{currentRoleMean:baseline,recentMean,adaptiveRecency:adaptive.mean,adaptiveWorkload:workload.mean,adaptiveUsageRate:workload.rateAtRecentUsage},evidence:{allGames:a.length,currentGames:current.length,recentGames:recent.length,roleBoundaryDetected:start>0,recentMinutes:minutes,previousMinutes:priorMinutes,usageChange:change,halfLifeAppearances:halfLife,recencyEffectiveGames:adaptive.effectiveGames,workloadEffectiveGames:workload.effectiveGames,opponentWeight:0},assumptions:{minimumRoleGames:5,minimumEffectiveGames:4,usageShiftThreshold:.2,workloadTolerance:.2,nonComparableMultiplier:.5,stableHalfLife:10,shiftHalfLife:3},limitations:['Adaptive weights are provisional, not trained or calibrated.','Effective sample size describes weight concentration, not independent evidence.','Recent workload is historical, not confirmed upcoming usage.','Opponent evidence remains separate pending matched predictive validation.']};
}
module.exports={adaptiveUsageWeighting};
