'use strict';
const count=v=>Number.isSafeInteger(v)&&v>=0;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const zero=v=>v===0?0:v;
function opportunityVolume(rows,{stat,opponent=null,line=null}={}){
 const base={version:'nhl-opportunity-volume-v1',productionEnabled:false,projection:null,independentEvidence:false,quality:{status:'UNAVAILABLE',verified:false,expectedGoals:null,shotDanger:null,shotLocation:null}};
 const empty=status=>({...base,status,role:null,current:null,recent:null,previous:null,opponent:null,otherOpponents:null,trend:null,opponentContrast:null,workloadBands:[]});
 if(!Array.isArray(rows)||!rows.length)return empty('INSUFFICIENT_HISTORY');
 const role=rows[0]?.role,shot=role==='SKATER'?'shots':'shotsAgainst',conversion=role==='SKATER'?'goals':'saves';
 if(!['SKATER','GOALIE'].includes(role)||rows.some(r=>!r||r.role!==role||typeof r.playerKey!=='string'||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||r.gameId==null||r.team==null||r.opp==null||String(r.team)===String(r.opp)||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!count(r.stats?.[shot])||!count(r.stats?.[conversion])||r.stats[conversion]>r.stats[shot]||(role==='GOALIE'&&(!count(r.stats.goalsAgainst)||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst)))||new Set(rows.map(r=>r.playerKey)).size!==1||new Set(rows.map(r=>String(r.gameId))).size!==rows.length)return empty('HISTORY_CONFLICT');
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId))),last=a.at(-1);
 let start=a.length-1;while(start>0&&['team','position','goalieRole','role'].every(k=>a[start-1][k]===last[k]))start--;
 const current=a.slice(start),recent=current.slice(-5),previous=current.slice(-10,-5),minShots=role==='SKATER'?20:50;
 function sample(b){
  const n=b.length,ready=n>=5,shots=b.map(r=>r.stats[shot]),total=shots.reduce((s,v)=>s+v,0),success=b.reduce((s,r)=>s+r.stats[conversion],0),seconds=b.reduce((s,r)=>s+r.seconds,0),avg=ready?mean(shots):null;
  const targetValid=b.every(r=>count(r.stats?.[stat]));
  const lineValid=Number.isFinite(line)&&line>=0;
  const pp=role==='SKATER'?b.filter(r=>count(r.powerPlaySeconds)&&r.powerPlaySeconds<=r.seconds):[];
  const ppReady=pp.length>=5&&pp.length/n>=.8;
  const sorted=[...shots].sort((x,y)=>x-y);
  return {games:n,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',opportunities:ready?total:null,averageOpportunities:avg,medianOpportunities:ready?(sorted[Math.floor((n-1)/2)]+sorted[Math.ceil((n-1)/2)])/2:null,opportunityStdDev:ready?Math.sqrt(mean(shots.map(v=>(v-avg)**2))):null,zeroOpportunityGames:ready?shots.filter(v=>v===0).length:null,opportunitiesPer60:ready?total*3600/seconds:null,averageMinutes:ready?seconds/60/n:null,conversions:ready?success:null,conversionRate:ready&&total>=minShots?success/total:null,conversionStatus:ready&&total>=minShots?'OBSERVED':'INSUFFICIENT_EVIDENCE',targetProductionAverage:ready&&targetValid?mean(b.map(r=>r.stats[stat])):null,lineComparison:ready&&targetValid&&lineValid?{above:b.filter(r=>r.stats[stat]>line).length,below:b.filter(r=>r.stats[stat]<line).length,push:b.filter(r=>r.stats[stat]===line).length}:null,powerPlay:{games:pp.length,coverage:n?pp.length/n:null,averageMinutes:ppReady?mean(pp.map(r=>r.powerPlaySeconds/60)):null}};
 }
 const c=sample(current),r=sample(recent),p=sample(previous);
 function contrast(x,y){
  if(x.status!=='OBSERVED'||y.status!=='OBSERVED')return null;
  const m=x.averageMinutes,k=y.averageMinutes,u=x.opportunitiesPer60,v=y.opportunitiesPer60;
  return {opportunityDelta:zero(x.averageOpportunities-y.averageOpportunities),minutesDelta:zero(m-k),opportunitiesPer60Delta:zero(u-v),workloadContribution:zero((m-k)*(u+v)/120),rateContribution:zero((u-v)*(m+k)/120),conversionRateDelta:x.conversionRate===null||y.conversionRate===null?null:zero(x.conversionRate-y.conversionRate)};
 }
 const h=opponent==null?null:sample(current.filter(x=>String(x.opp)===String(opponent))),other=opponent==null?null:sample(current.filter(x=>String(x.opp)!==String(opponent)));
 const center=r.averageMinutes;
 const workloadBands=center===null?[]:[['LOW',m=>m<center*.8],['COMPARABLE',m=>m>=center*.8&&m<=center*1.2],['HIGH',m=>m>center*1.2]].map(([id,test])=>({id,...sample(current.filter(x=>test(x.seconds/60)))}));
 return {...base,status:c.status==='OBSERVED'?'DESCRIPTIVE_OPPORTUNITY_READY':'INSUFFICIENT_CURRENT_ROLE',role,opportunityType:shot,conversionType:conversion,roleBoundaryDetected:start>0,current:c,recent:r,previous:p,opponent:h,otherOpponents:other,trend:contrast(r,p),opponentContrast:h?contrast(h,other):null,workloadBands,limitations:['Shots on goal are observed volume, not all attempts, touches or scoring chances.','Shot conversion is observed outcome efficiency, not direct shot quality or sustainable skill.','Usage/rate decomposition is arithmetic, not causal.','Five appearances, 20 skater shots or 50 goalie shots, 80% power-play coverage and 20% workload bands are provisional.','Historical ice time and opponent comparisons do not verify upcoming assignments.']};
}
module.exports={opportunityVolume};
