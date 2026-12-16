'use strict';
// Observed exposure only. No forecasts or inferred assignments.
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const zero=x=>x===0?0:x;
function advancedUsage(rows,{stat,opponent=null,line=null}={}){
 const base={version:'nhl-advanced-usage-v1',productionEnabled:false,projection:null,independentEvidence:false};
 const empty=status=>({...base,status,current:null,recent:null,previous:null,opponent:null,otherOpponents:null,opponentContrast:null,trend:null,workloadBands:[]});
 if(!Array.isArray(rows)||!rows.length)return empty('INSUFFICIENT_HISTORY');
 if(rows.some(r=>!r||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||r.gameId==null||r.team==null||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!Number.isFinite(r.stats?.[stat])||r.stats[stat]<0)||new Set(rows.map(r=>String(r.gameId))).size!==rows.length||new Set(rows.map(r=>r.playerKey)).size!==1)return empty('HISTORY_CONFLICT');
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId))),last=a.at(-1);
 let i=a.length-1;while(i>0&&a[i-1].team===last.team&&a[i-1].position===last.position&&a[i-1].goalieRole===last.goalieRole&&a[i-1].role===last.role)i--;
 const current=a.slice(i),recent=current.slice(-5),previous=current.slice(-10,-5);
 function sample(b){
  const n=b.length,ready=n>=5;
  const m=b.map(r=>r.seconds/60).sort((x,y)=>x-y),v=b.map(r=>r.stats[stat]),sec=b.reduce((s,r)=>s+r.seconds,0);
  const avg=ready?mean(m):null;
  const pp=b.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
  return {games:n,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',averageMinutes:avg,medianMinutes:ready?(m[Math.floor((n-1)/2)]+m[Math.ceil((n-1)/2)])/2:null,minimumMinutes:ready?m[0]:null,maximumMinutes:ready?m.at(-1):null,minutesStdDev:ready?Math.sqrt(mean(m.map(x=>(x-avg)**2))):null,productionAverage:ready?mean(v):null,productionPer60:ready?v.reduce((s,x)=>s+x,0)*3600/sec:null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:v.filter(x=>x>line).length,below:v.filter(x=>x<line).length,push:v.filter(x=>x===line).length}:null,powerPlay:{games:pp.length,coverage:n?pp.length/n:null,averageMinutes:last.role==='SKATER'&&pp.length>=5&&pp.length/n>=.8?mean(pp.map(r=>r.powerPlaySeconds/60)):null}};
 }
 const c=sample(current),r=sample(recent),p=sample(previous);
 const compare=(x,y)=>x.status==='OBSERVED'&&y.status==='OBSERVED'?{minutesDelta:zero(x.averageMinutes-y.averageMinutes),productionDelta:zero(x.productionAverage-y.productionAverage),per60Delta:zero(x.productionPer60-y.productionPer60)}:null;
 const h=opponent==null?null:sample(current.filter(x=>String(x.opp)===String(opponent))),other=opponent==null?null:sample(current.filter(x=>String(x.opp)!==String(opponent)&&x.opp!=null));
 const center=r.averageMinutes;
 const bands=center===null?[]:[['LOW',x=>x<center*.8],['COMPARABLE',x=>x>=center*.8&&x<=center*1.2],['HIGH',x=>x>center*1.2]].map(([id,test])=>({id,...sample(current.filter(x=>test(x.seconds/60)))}));
 return {...base,status:c.status==='OBSERVED'?'DESCRIPTIVE_USAGE_READY':'INSUFFICIENT_CURRENT_ROLE',roleBoundaryDetected:i>0,current:c,recent:r,previous:p,opponent:h,otherOpponents:other,opponentContrast:h?compare(h,other):null,trend:compare(r,p),workloadBands:bands,limitations:['Current role inferred only from recorded team, position and goalie role.','Five appearances per group and 20% workload bands are provisional.','Opponent contrasts are observational and may reflect other conditions.','Ice time is exposure, not verified opportunity quality.']};
}
module.exports={advancedUsage};
