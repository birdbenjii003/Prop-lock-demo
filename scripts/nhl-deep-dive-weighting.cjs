'use strict';
const {compareRanges}=require('./nhl-deep-dive-ranges.cjs');
const {conflicts}=require('./nhl-deep-dive-conflicts.cjs');
const {distribution:describeHistory,describe}=require('./nhl-deep-dive-distribution.cjs');
const {usage}=require('./nhl-deep-dive-usage.cjs');
const {opportunity}=require('./nhl-deep-dive-opportunity.cjs');
const {matchup}=require('./nhl-deep-dive-matchup.cjs');
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const sameRole=(a,b)=>a.team===b.team&&a.position===b.position&&a.goalieRole===b.goalieRole;
function candidates(rows,stat){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
 const last=a.at(-1);let start=a.length-1;
 while(start>0&&sameRole(a[start-1],last))start--;
 const current=last?a.slice(start):[],recent=current.slice(-5);
 const workload=mean(recent.map(r=>r.seconds));
 const comparable=recent.length>=5?current.filter(r=>Math.abs(r.seconds-workload)<=workload*.2):[];
 const avg=b=>b.length>=5?mean(b.map(r=>r.stats[stat])):null;
 const weights=current.map((r,i)=>2**(-(current.length-1-i)/5));
 const sum=weights.reduce((s,w)=>s+w,0);
 const weighted=current.length>=5?current.reduce((s,r,i)=>s+r.stats[stat]*weights[i],0)/sum:null;
 const exposure=current.reduce((s,r)=>s+r.seconds,0);
 return {status:'EXPERIMENTAL_ONLY',productionEnabled:false,estimates:{baseline:avg(a),currentRole:avg(current),recent5:avg(recent),recencyWeighted:weighted,comparableWorkload:avg(comparable),usageAdjusted:recent.length>=5&&exposure>0?current.reduce((s,r)=>s+r.stats[stat],0)/exposure*workload:null},samples:{all:a.length,currentRole:current.length,recent5:recent.length,comparableWorkload:comparable.length},assumptions:{halfLifeAppearances:5,workloadTolerance:.2,minimumGames:5},limitations:['Historical workload only; upcoming usage unconfirmed.','Candidate weights are provisional and not selected for production.']};
}
function audit(rows,fields){
 const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const dates=[...new Set(ordered.map(r=>r.date))],cutoff=dates[Math.floor(dates.length*.6)]??null;
 const groups=new Map(),results={},conflictCoverage={},rangeCases={};
 for(let i=0;i<ordered.length;){
  let j=i+1;while(j<ordered.length&&ordered[j].date===ordered[i].date)j++;
  for(const target of ordered.slice(i,j)){
   const key=target.playerKey+':'+target.role,prior=groups.get(key)||[];
   const goalieRole=prior.at(-1)?.goalieRole;
   if(target.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))continue;
   const own=target.role==='GOALIE'?prior.filter(r=>r.goalieRole===goalieRole):prior;
   for(const stat of fields[target.role]){
    const weighting=candidates(own,stat),e={...weighting.estimates};
    if(!Number.isFinite(e.baseline))continue;
    const distribution=describe(own.map(r=>r.stats[stat]));
    e.historicalMedian=distribution.median;
    e.historicalTrimmedMean=distribution.trimmedMean;
    const m=matchup(own,stat,Math.floor(e.baseline)+.5,target.opp);
    e.opponentAdjusted=m.experimentalEstimate;
    e.adaptiveOpponent=m.adaptive.estimate;
    e.adaptiveOtherBaseline=Number.isFinite(m.adaptive.estimate)?m.currentRoleOtherOpponents.average:null;
    const line=Math.floor(e.baseline)+.5;
    const evidence=conflicts({line,consistency:describeHistory(own,stat,line),weighting,matchupHistory:m,usage:usage(own,{stat,opponent:target.opp}),opportunity:opportunity(own,{opponent:target.opp})});
    const key=target.role+':'+stat,period=target.date<cutoff?'development':'holdout';
    const group=conflictCoverage[key]??={development:{n:0,statuses:{},flags:{},context:{}},holdout:{n:0,statuses:{},flags:{},context:{}}};
    (rangeCases[key]??=[]).push({date:target.date,gameId:target.gameId,playerKey:target.playerKey,estimate:e.baseline,actual:target.stats[stat],sd:distribution.sd,depth:own.length,conflict:evidence.status==='OBSERVED_CONFLICT',line});
    const q=group[period];q.n++;
    q.statuses[evidence.status]=(q.statuses[evidence.status]||0)+1;
    for(const f of evidence.flags)q.flags[f.code]=(q.flags[f.code]||0)+1;
    for(const f of evidence.context)q.context[f.code]=(q.context[f.code]||0)+1;
    const bucket=results[target.role+':'+stat]??={development:{},holdout:{}};
    const split=bucket[target.date<cutoff?'development':'holdout'];
    for(const [name,v] of Object.entries(e)){
     if(!Number.isFinite(v))continue;
     const m=split[name]??={n:0,error:0,matchedBaselineError:0};
     m.n++;m.error+=Math.abs(v-target.stats[stat]);m.matchedBaselineError+=Math.abs(e.baseline-target.stats[stat]);
    }
   }
  }
  for(const r of ordered.slice(i,j)){const key=r.playerKey+':'+r.role;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
  i=j;
 }
 for(const b of Object.values(results))for(const s of Object.values(b))for(const m of Object.values(s)){m.mae=m.error/m.n;m.matchedBaselineMAE=m.matchedBaselineError/m.n;}
 return {status:'EXPLORATORY_COMPARISON',cutoff,results,rangeEvaluation:Object.fromEntries(Object.entries(rangeCases).map(([key,cases])=>[key,compareRanges(cases)])),conflictCoverage,conflictLineType:'SYNTHETIC_BASELINE_FLOOR_PLUS_HALF',productionEnabled:false,marketLinesVerified:false};
}
module.exports={candidates,audit};
