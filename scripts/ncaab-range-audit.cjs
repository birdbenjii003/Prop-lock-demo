'use strict';
const assert=require('node:assert/strict');
const {NBA_STATS}=require('./nba-history-foundation');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId)||a.playerKey.localeCompare(b.playerKey);
const mean=v=>v.reduce((a,b)=>a+b,0)/v.length;
function buildCases(rows){
 const groups=new Map(),out=Object.fromEntries(Object.keys(NBA_STATS).map(k=>[k,[]]));
 for(const r of rows){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 for(const history of groups.values()){
  history.sort(order);
  for(const target of history){
   const prior=history.filter(r=>r.date<target.date);
   if(!prior.length||prior.at(-1).team!==target.team)continue;
   let i=prior.length-1;while(i>0&&prior[i-1].team===target.team)i--;
   const current=prior.slice(i);if(current.length<8)continue;
   for(const [stat,read] of Object.entries(NBA_STATS)){
    const values=current.map(read),estimate=mean(values),recent=values.slice(-10).sort((a,b)=>a-b),actual=read(target);
    assert.ok([estimate,actual,...recent].every(Number.isFinite));
    out[stat].push({date:target.date,gameId:target.gameId,playerKey:target.playerKey,estimate,actual,observedLow:recent[Math.floor((recent.length-1)*.1)],observedHigh:recent[Math.ceil((recent.length-1)*.9)]});
   }
  }
 }
 return out;
}
function intervalFor(history,target,{minCases=100,minGames=20,minPlayers=50}={}){
 const prior=history.filter(x=>x.date<target.date);
 if(prior.length<minCases||new Set(prior.map(x=>x.gameId)).size<minGames||new Set(prior.map(x=>x.playerKey)).size<minPlayers)return null;
 const residuals=prior.map(x=>x.actual-x.estimate).sort((a,b)=>a-b),n=residuals.length;
 const lo=residuals[Math.floor((n-1)*.1)],hi=residuals[Math.ceil((n-1)*.9)];
 return {low:Math.max(0,target.estimate+lo),high:Math.max(0,target.estimate+hi),trainingCases:n};
}
function grade(cases,options){
 const sorted=[...cases].sort(order),prior=[],games=new Set(),players=new Set();let n=0,inside=0,observedInside=0,width=0,observedWidth=0,absError=0,below=0,above=0,firstDate=null,lastDate=null;
 for(let i=0;i<sorted.length;){
  let end=i+1;while(end<sorted.length&&sorted[end].date===sorted[i].date)end++;
  for(const target of sorted.slice(i,end)){
   const interval=intervalFor(prior,target,options);if(!interval)continue;
   n++;games.add(target.gameId);players.add(target.playerKey);firstDate??=target.date;lastDate=target.date;
   inside+=Number(target.actual>=interval.low&&target.actual<=interval.high);below+=Number(target.actual<interval.low);above+=Number(target.actual>interval.high);
   observedInside+=Number(target.actual>=target.observedLow&&target.actual<=target.observedHigh);
   width+=interval.high-interval.low;observedWidth+=target.observedHigh-target.observedLow;absError+=Math.abs(target.estimate-target.actual);
  }
  prior.push(...sorted.slice(i,end));i=end;
 }
 return {eligible:sorted.length,evaluated:n,warmup:sorted.length-n,distinctGames:games.size,distinctPlayers:players.size,firstDate,lastDate,nominalCoverage:.8,empirical:{inside,below,above,coverage:n?inside/n:null,meanWidth:n?width/n:null},observedRange:{inside:observedInside,coverage:n?observedInside/n:null,meanWidth:n?observedWidth/n:null},baselineMAE:n?absError/n:null,status:n>=100&&games.size>=20&&players.size>=50?'BOUNDED_OUTCOME_EVIDENCE':'INSUFFICIENT_EVALUATION'};
}
function audit(rows){
 const cases=buildCases(rows),stats=Object.fromEntries(Object.entries(cases).map(([stat,items])=>[stat,grade(items)]));
 return {status:'NCAAB_WALK_FORWARD_RANGE_AUDIT',stats,productionEnabled:false,calibrationVerified:false,limitations:['Fixed 80% nominal residual interval; only earlier-date errors are used. No same-date or target outcome enters range construction.','Current-team mean with at least eight observed appearances; not confirmed current rotation or full schedule.','Correlated and selected historical games; empirical coverage is not a guaranteed probability. No external season or market validation.']};
}
async function main(){const {report,rows}=await batch({offline:true,target:448,dates:DENSE_DATES});assert.equal(report.requests,0);assert.equal(report.status,'BOUNDED_HISTORY_READY');const q=audit(rows);assert.equal(Object.keys(q.stats).length,11);console.log('NCAAB_RANGE_AUDIT',JSON.stringify(q));console.log('NCAAB_RANGE_CACHE',JSON.stringify({games:report.completed,rows:report.rows,requests:report.requests}));}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={buildCases,intervalFor,grade,audit};
