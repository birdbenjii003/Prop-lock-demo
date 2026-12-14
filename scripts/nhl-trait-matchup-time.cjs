'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
const {cohort,matchingSpec,matchProfile}=require('./nhl-trait-comparable-players.cjs');
function matchupTime(own,rows,{role,stat,line,asOf,playerKey,opponent,goalieRole=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false};
 const diagnostics={evaluated:0,priorProfileUnavailable:0,roleOrTeamBoundary:0,eligible:0,strictMatched:0,strictRejected:0,missingRequired:{},outsideTolerance:{},optionalMissing:{},conversionEligible:0,conversionMissingPriorEfficiency:0,conversionInvalidObserved:0,broaderOnly:0};
 const empty=status=>({...base,status,matches:[],sample:null,diagnostics,broader:null});
 if(!opponent)return empty('OPPONENT_UNAVAILABLE');
 if(!fields[role]?.includes(stat))return empty('INVALID_STAT');
 if(role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))return empty('GOALIE_ROLE_REQUIRED');
 const opts={role,stat,asOf,goalieRole},target=cohort(own,opts);
 if(!target)return empty('INSUFFICIENT_PLAYER_TRAITS');
 const spec=matchingSpec(target,role,stat),groups=new Map(),matches=[],broader=[];
 for(const r of rows){if(r.role!==role||r.date>=asOf||r.playerKey===playerKey)continue;const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 let evaluated=0,eligible=0;
 for(const [key,a] of groups){
  if(new Set(a.map(r=>r.gameId)).size!==a.length)continue;
  a.sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
  for(let i=0;i<a.length;i++){
   const g=a[i];
   if(g.opp!==opponent||g.position!==target.position||(role==='GOALIE'&&g.goalieRole!==goalieRole))continue;
   evaluated++;diagnostics.evaluated++;
   const p=cohort(a.slice(0,i),{...opts,asOf:g.date});
   if(!p){diagnostics.priorProfileUnavailable++;continue;}
   if(p.team!==g.team||p.position!==g.position||p.goalieRole!==(g.goalieRole??null)){diagnostics.roleOrTeamBoundary++;continue;}
   eligible++;diagnostics.eligible++;
   const bump=(bucket,k)=>{bucket[k]=(bucket[k]??0)+1;};
   for(const k of spec.metrics){
    if(!Number.isFinite(target.metrics[k])||!Number.isFinite(p.metrics[k]))bump(spec.required.includes(k)?diagnostics.missingRequired:diagnostics.optionalMissing,k);
    else if(Math.abs(p.metrics[k]-target.metrics[k])>spec.limits[k])bump(diagnostics.outsideTolerance,k);
   }
   const match=matchProfile(target,p,spec);
   if(!match){
    diagnostics.strictRejected++;
    // Broader reference retains all required tolerances, but does not gate on optional efficiency or PP differences.
    const relaxed=matchProfile(target,p,{...spec,metrics:spec.required});
    if(relaxed){diagnostics.broaderOnly++;broader.push({playerKey:key,gameId:g.gameId,date:g.date,value:g.stats[stat],baseline:p.metrics.propRate*p.metrics.minutes/60,minutes:g.seconds/60,requiredDistance:relaxed.distance,optionalDifferences:spec.metrics.filter(k=>!spec.required.includes(k)&&Number.isFinite(target.metrics[k])&&Number.isFinite(p.metrics[k])&&Math.abs(p.metrics[k]-target.metrics[k])>spec.limits[k])});}
    continue;
   }
   diagnostics.strictMatched++;
   const shots=g.stats[role==='SKATER'?'shots':'shotsAgainst'],converted=g.stats[role==='SKATER'?'goals':'saves'];
   if(!Number.isFinite(p.metrics.efficiency))diagnostics.conversionMissingPriorEfficiency++;
   else if(!Number.isInteger(shots)||shots<0||!Number.isInteger(converted)||converted<0||converted>shots)diagnostics.conversionInvalidObserved++;
   else diagnostics.conversionEligible++;
   matches.push({playerKey:key,gameId:g.gameId,date:g.date,team:g.team,priorGames:p.games,priorMetrics:p.metrics,...match,value:g.stats[stat],minutes:g.seconds/60,observedShots:g.stats[role==='SKATER'?'shots':'shotsAgainst'],observedConverted:g.stats[role==='SKATER'?'goals':'saves'],baseline:p.metrics.propRate*p.metrics.minutes/60});
  }
 }
 matches.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)||a.playerKey.localeCompare(b.playerKey));
 function summarize(a){
  const n=a.length,players=new Set(a.map(r=>r.playerKey)).size,games=new Set(a.map(r=>r.gameId)).size,ready=n>=15&&players>=5&&games>=5;
  const values=a.map(r=>r.value),mean=f=>a.reduce((s,r)=>s+f(r),0)/n;
  return {appearances:n,players,games,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ready?describe(values):null,meanBaseline:ready?mean(r=>r.baseline):null,meanDelta:ready?mean(r=>r.value-r.baseline):null,meanMinutes:ready?mean(r=>r.minutes):null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 const sample=summarize(matches);
 const broaderSample=summarize(broader);
 const combinedSample=summarize([...matches,...broader]);
 return {...base,status:sample.production?'DESCRIPTIVE_MATCHUP_TIME_SAMPLE':'LIMITED_MATCHUP_TIME_SAMPLE',evaluated,eligible,target,matches,sample,diagnostics,broader:{kind:'EXPLORATORY_REQUIRED_TRAITS_ONLY',additionalMatches:broader,additionalSample:broaderSample,combinedSample,productionEnabled:false,independentEvidence:false,adjustment:null},fullProfile:summarize(matches.filter(r=>r.evidenceLevel==='ALL_SELECTED_METRICS')),partialProfile:summarize(matches.filter(r=>r.evidenceLevel==='PARTIAL_PROFILE')),limitations:['Peer profile uses only dates before its matchup; target profile uses dates before research cutoff.','Observed matchup role is retrospective and not a confirmed upcoming assignment.','Repeated players and games are dependent; no causal opponent effect or forecast.','Thresholds are provisional.']};
}
module.exports={matchupTime};
