'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Prior-only same-role player baselines, excluding the evaluated opponent.
function competitionAdjusted(rows,{role,stat,opponent,asOf,playerKey,position,goalieRole=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,causalEffectVerified:false};
 const empty=status=>({...base,status,all:null,recent:null,other:null,contrast:null});
 if(!opponent)return empty('OPPONENT_REQUIRED');
 if(!fields[role]?.includes(stat)||!/^\d{4}-\d{2}-\d{2}$/.test(asOf))return empty('INVALID_INPUT');
 if(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf&&r.playerKey!==playerKey);
 if(new Set(relevant.map(r=>r.playerKey+':'+r.gameId)).size!==relevant.length)return empty('HISTORY_CONFLICT');
 const groups=new Map(),against=[],other=[];
 for(const r of relevant){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 let evaluated=0,withheld=0;
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
  for(let i=0;i<a.length;i++){
   const g=a[i];
   if(role==='SKATER'?g.position!==position:g.goalieRole!==goalieRole)continue;
   evaluated++;
   const prior=a.slice(0,i).filter(r=>r.date<g.date);
   let start=prior.length;
   while(start>0&&prior[start-1].team===g.team&&prior[start-1].position===g.position&&prior[start-1].goalieRole===g.goalieRole)start--;
   const b=prior.slice(start).filter(r=>r.opp!==g.opp).slice(-10);
   if(b.length<5){withheld++;continue;}
   const seconds=b.reduce((s,r)=>s+r.seconds,0),total=b.reduce((s,r)=>s+r.stats[stat],0);
   if(seconds<=0||!Number.isFinite(total)||!Number.isFinite(g.stats[stat])||g.seconds<=0){withheld++;continue;}
   const expected=total/b.length,expectedAtObservedMinutes=total/seconds*g.seconds;
   const record={playerKey:g.playerKey,gameId:g.gameId,date:g.date,expected,actual:g.stats[stat],expectedAtObservedMinutes};
   (g.opp===opponent?against:other).push(record);
  }
 }
 const avg=(a,f)=>a.reduce((s,r)=>s+f(r),0)/a.length;
 function summarize(a){
  const appearances=a.length,players=new Set(a.map(r=>r.playerKey)).size,games=new Set(a.map(r=>r.gameId)).size,ready=appearances>=15&&players>=5&&games>=5;
  const expected=ready?avg(a,r=>r.expected):null,actual=ready?avg(a,r=>r.actual):null;
  return {appearances,players,games,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',expected,actual,delta:ready?actual-expected:null,percentDifference:ready&&expected>0?(actual/expected-1)*100:null,workloadDelta:ready?avg(a,r=>r.expectedAtObservedMinutes-r.expected):null,rateDelta:ready?avg(a,r=>r.actual-r.expectedAtObservedMinutes):null,residualDistribution:ready?describe(a.map(r=>r.actual-r.expected)):null};
 }
 const dates=[...new Set(against.map(r=>r.date))].sort().slice(-10);
 const all=summarize(against),recent=summarize(against.filter(r=>dates.includes(r.date))),comparison=summarize(other);
 return {...base,status:all.status==='OBSERVED'?'DESCRIPTIVE_COMPETITION_ADJUSTED':'INSUFFICIENT_COMPETITION_EVIDENCE',evaluated,withheld,all,recent,other:comparison,contrast:all.delta!==null&&comparison.delta!==null?{residualDifference:all.delta-comparison.delta,kind:'PRIOR_PLAYER_BASELINE_RESIDUAL_CONTRAST'}:null,limitations:['Prior baselines exclude each evaluated opponent and use at most ten same-role same-team appearances.','No same-day or future outcomes used.','This adjusts for observed player production, not every schedule or tactical confounder.','Observed ice time is retrospective. No causal or predictive adjustment.']};
}
module.exports={competitionAdjusted};
