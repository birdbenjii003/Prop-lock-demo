'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const zero=v=>v===0?0:v;
const same=(a,b)=>['team','position','goalieRole','role'].every(k=>a[k]===b[k]);
function lineConsistency(rows,{stat,line=null,opponent=null}={}){
 const base={version:'nhl-line-consistency-v1',productionEnabled:false,overProbability:null,underProbability:null,independentEvidence:false};
 const empty=status=>({...base,status,all:null,current:null,recent5:null,recent10:null,previous5:null,opponent:null,venue:null,workloadBands:[],recentChange:null});
 if(!Array.isArray(rows)||!rows.length)return empty('INSUFFICIENT_HISTORY');
 const role=rows[0]?.role;
 if(!fields[role]?.includes(stat)||rows.some(r=>!r||r.role!==role||typeof r.playerKey!=='string'||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||r.gameId==null||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!Number.isSafeInteger(r.stats?.[stat])||r.stats[stat]<0)||new Set(rows.map(r=>r.playerKey)).size!==1||new Set(rows.map(r=>String(r.gameId))).size!==rows.length)return empty('HISTORY_CONFLICT');
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId))),last=a.at(-1);
 let start=a.length-1;while(start>0&&same(a[start-1],last))start--;
 const current=a.slice(start),recent=current.slice(-5),previous=current.slice(-10,-5),validLine=Number.isFinite(line)&&line>=0;
 function sample(b){
  const n=b.length,ready=n>=5,v=b.map(r=>r.stats[stat]),avg=ready?mean(v):null,sorted=[...v].sort((x,y)=>x-y);
  const median=ready?(sorted[Math.floor((n-1)/2)]+sorted[Math.ceil((n-1)/2)])/2:null;
  const sd=ready?Math.sqrt(mean(v.map(x=>(x-avg)**2))):null;
  const freq=new Map();for(const x of v)freq.set(x,(freq.get(x)||0)+1);
  let comparison=null;
  if(ready&&validLine){
   const margins=v.map(x=>zero(x-line)),above=margins.filter(x=>x>0),below=margins.filter(x=>x<0),push=margins.filter(x=>x===0).length;
   const near=margins.filter(x=>Math.abs(x)<=1).length;
   const sides=margins.map(x=>x>0?'ABOVE':x<0?'BELOW':'PUSH');
   let longest={ABOVE:0,BELOW:0,PUSH:0},run=0,side=null;
   for(const x of sides){run=x===side?run+1:1;side=x;longest[x]=Math.max(longest[x],run);}
   comparison={above:above.length,below:below.length,push,aboveFrequency:above.length/n,belowFrequency:below.length/n,pushFrequency:push/n,meanMargin:zero(mean(margins)),averageAboveMargin:above.length?mean(above):null,averageBelowMargin:below.length?mean(below):null,withinOneUnit:near,withinOneUnitFrequency:near/n,longestStreak:longest,currentStreak:{side,length:run}};
  }
  return {games:n,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',mean:avg,median,standardDeviation:sd,medianAbsoluteDeviation:ready?(()=>{const d=v.map(x=>Math.abs(x-median)).sort((x,y)=>x-y);return (d[Math.floor((n-1)/2)]+d[Math.ceil((n-1)/2)])/2;})():null,zeroGames:ready?v.filter(x=>x===0).length:null,distribution:ready?[...freq].sort((x,y)=>x[0]-y[0]).map(([value,count])=>({value,count,frequency:count/n})):null,lineComparison:comparison};
 }
 const r=sample(recent),p=sample(previous),center=recent.length>=5?mean(recent.map(x=>x.seconds)):null;
 const bands=center===null?[]:[['LOW',x=>x<center*.8],['COMPARABLE',x=>x>=center*.8&&x<=center*1.2],['HIGH',x=>x>center*1.2]].map(([id,test])=>({id,...sample(current.filter(x=>test(x.seconds)))}));
 return {...base,status:current.length>=5?'DESCRIPTIVE_CONSISTENCY_READY':'INSUFFICIENT_CURRENT_ROLE',roleBoundaryDetected:start>0,line:validLine?line:null,all:sample(a),current:sample(current),recent5:r,recent10:sample(current.slice(-10)),previous5:p,opponent:opponent==null?null:sample(current.filter(x=>String(x.opp)===String(opponent))),venue:{home:sample(current.filter(x=>x.venueSide==='home')),away:sample(current.filter(x=>x.venueSide==='away'))},workloadBands:bands,recentChange:r.lineComparison&&p.lineComparison?{aboveFrequencyDelta:zero(r.lineComparison.aboveFrequency-p.lineComparison.aboveFrequency),meanMarginDelta:zero(r.lineComparison.meanMargin-p.lineComparison.meanMargin)}:null,limitations:['Historical frequencies are not predictive probabilities.','Streaks refer to observed appearances, not necessarily consecutive scheduled games.','Five-game gate and one-unit near-line threshold are provisional; near-line sensitivity is stat dependent.','No observations discarded as outliers.']};
}
module.exports={lineConsistency};
