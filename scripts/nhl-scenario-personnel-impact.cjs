'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Co-appearance contrasts are descriptive; non-observation is never a confirmed injury.
function personnelImpact(own,rows,{role,stat,line,asOf,opponent}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,injuryStatus:'UNAVAILABLE',confirmedAbsences:[],upcomingVerified:false};
 const empty=status=>({...base,status,teammates:[],opponents:[],windowGames:0});
 if(!fields[role]?.includes(stat)||typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf)return empty('INVALID_INPUT');
 const history=own.filter(r=>r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)),last=history.at(-1);
 if(!last)return empty('INSUFFICIENT_HISTORY');
 const key=r=>r.playerKey+':'+r.gameId;
 if(new Set(history.map(key)).size!==history.length||history.some(r=>!Number.isFinite(r.stats?.[stat])||r.stats[stat]<0||!Number.isFinite(r.seconds)||r.seconds<=0))return empty('HISTORY_CONFLICT');
 let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const current=history.slice(start).slice(-40),byGame=new Map(current.map(r=>[r.gameId,r]));
 const accepted=rows.filter(r=>r.date<asOf&&byGame.has(r.gameId));
 if(new Set(accepted.map(key)).size!==accepted.length)return empty('HISTORY_CONFLICT');
 const games=new Map();
 for(const r of accepted){
  const g=byGame.get(r.gameId);
  if(r.date!==g.date||!((r.team===g.team&&r.opp===g.opp)||(r.team===g.opp&&r.opp===g.team)))return empty('HISTORY_CONFLICT');
  const a=games.get(r.gameId)??[];a.push(r);games.set(r.gameId,a);
 }
 // Even adequate observed roster coverage is not proof of a complete lineup.
 const covered=(g,team)=>new Set((games.get(g.gameId)??[]).filter(r=>r.team===team&&r.role==='SKATER').map(r=>r.playerKey)).size>=12;
 function sample(a){
  const n=a.length,ready=n>=5,seconds=a.reduce((s,r)=>s+r.seconds,0),values=a.map(r=>r.stats[stat]),sum=values.reduce((s,v)=>s+v,0);
  return {games:n,production:ready?describe(values):null,minutes:ready?seconds/60/n:null,per60:ready?sum*3600/seconds:null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 function analyze(window,team,scope){
  const eligible=window.filter(g=>covered(g,team)),peers=new Map();
  for(const g of eligible)for(const r of games.get(g.gameId)??[]){
   if(r.team!==team||r.playerKey===last.playerKey||!['SKATER','GOALIE'].includes(r.role))continue;
   const p=peers.get(r.playerKey)??{playerKey:r.playerKey,role:r.role,games:new Set()};
   p.games.add(g.gameId);peers.set(r.playerKey,p);
  }
  const entries=[...peers.values()].filter(p=>p.games.size>=5).sort((a,b)=>a.playerKey.localeCompare(b.playerKey)).map(p=>{
   const present=eligible.filter(g=>p.games.has(g.gameId)),notObserved=eligible.filter(g=>!p.games.has(g.gameId)),a=sample(present),b=sample(notObserved);
   const ready=a.production!==null&&b.production!==null;
   const workloadDelta=ready?present.length&&notObserved.reduce((s,r)=>s+r.seconds,0)/notObserved.length*a.per60/3600-a.production.mean:null;
   return {playerKey:p.playerKey,role:p.role,present:a,notObserved:b,unknownGames:window.length-eligible.length,absenceVerified:false,contrast:ready?{productionDelta:b.production.mean-a.production.mean,minutesDelta:b.minutes-a.minutes,per60Delta:b.per60-a.per60,workloadDelta,rateDelta:b.production.mean-a.production.mean-workloadDelta,kind:'COAPPEARANCE_NOT_CAUSAL_INJURY_EFFECT'}:null};
  });
  return {scope,team,games:window.length,eligibleGames:eligible.length,coverageVerified:false,entries};
 }
 const teammates=analyze(current,last.team,'OWN_TEAM');
 const opposing=opponent?analyze(current.filter(r=>r.opp===opponent),opponent,'DIRECT_OPPONENT'):null;
 return {...base,status:current.length>=5?'DESCRIPTIVE_PERSONNEL_IMPACT':'INSUFFICIENT_HISTORY',windowGames:current.length,teammates:teammates.entries,opponents:opposing?.entries??[],coverage:{own:teammates,opponent:opposing},missing:['VERIFIED_HISTORICAL_INJURIES','VERIFIED_LINEUPS','VERIFIED_UPCOMING_AVAILABILITY','ROSTER_MEMBERSHIP_AT_GAME_TIME'],limitations:['At least twelve observed skaters per sampled side is a provisional coverage screen, not verified completeness.','Non-observation can reflect injury, scratch, trade, quarantine or missing records.','Direct opponent evidence uses only target appearances against that team.','Workload and rate decomposition is arithmetic, not causal.','No verified injury feed or predictive adjustment.']};
}
module.exports={personnelImpact};
