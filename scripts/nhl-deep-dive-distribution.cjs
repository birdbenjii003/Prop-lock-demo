'use strict';
// Descriptive distributions: retain all valid observations, never discard extremes.
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function quantile(sorted,p){if(!sorted.length)return null;const i=(sorted.length-1)*p,k=Math.floor(i);return sorted[k]+(sorted[Math.ceil(i)]-sorted[k])*(i-k);}
function describe(values){
 const a=[...values].sort((x,y)=>x-y),n=a.length;
 if(!n)return {n:0,mean:null,median:null,sd:null,quantiles:null,trimmedMean:null,outliers:null};
 const avg=mean(a),median=quantile(a,.5),q1=quantile(a,.25),q3=quantile(a,.75),iqr=q3-q1;
 const trim=Math.floor(n*.1);
 const outliers=n>=10&&iqr>0?{low:a.filter(v=>v<q1-1.5*iqr).length,high:a.filter(v=>v>q3+1.5*iqr).length}:null;
 return {n,mean:avg,median,sd:Math.sqrt(mean(a.map(v=>(v-avg)**2))),quantiles:{min:a[0],p10:quantile(a,.1),q1,q3,p90:quantile(a,.9),max:a.at(-1)},trimmedMean:n>=10?mean(a.slice(trim,n-trim)):null,outliers};
}
function distribution(rows,stat,line){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId)),last=a.at(-1);
 let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=last?a.slice(start):[];
 function summarize(b){
  const values=b.map(r=>r.stats[stat]),production=describe(values),usage=describe(b.map(r=>r.seconds/60)),n=b.length;
  const above=values.filter(v=>v>line).length,below=values.filter(v=>v<line).length,push=values.filter(v=>v===line).length;
  const validLine=Number.isFinite(line)&&line>=0;
  return {production,usage,zeroGames:values.filter(v=>v===0).length,lineComparison:validLine&&n?{above,below,push,aboveFrequency:above/n,belowFrequency:below/n,pushFrequency:push/n}:null,meanMedianConflict:validLine&&n>=5&&(production.mean-line)*(production.median-line)<0,meanMedianGap:n?production.mean-production.median:null};
 }
 return {status:a.length>=5?'DESCRIPTIVE_ONLY':'INSUFFICIENT_HISTORY',all:summarize(a),currentRole:summarize(current),recent:summarize(current.slice(-10)),productionEnabled:false,limitations:['Observed appearances only; distribution is not a predictive interval.','Outlier counts use Tukey fences only with at least ten observations and positive IQR.','Trimmed means and medians are alternative references, not calibrated forecasts.']};
}
module.exports={describe,distribution};
