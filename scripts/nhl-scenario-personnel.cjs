'use strict';
// Co-appearance is observed evidence. Missing teammate rows are NOT verified absences.
function personnel(own,rows,{stat,line,asOf}){
 const ordered=[...own].filter(r=>r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)),last=ordered.at(-1);
 const base={productionEnabled:false,adjustment:null,confirmedAbsences:[],injuryStatus:'UNAVAILABLE',upcomingLineupVerified:false};
 if(!last)return {...base,status:'INSUFFICIENT_HISTORY',teammates:[]};
 let start=ordered.length-1;
 while(start>0&&ordered[start-1].team===last.team&&ordered[start-1].position===last.position&&ordered[start-1].goalieRole===last.goalieRole)start--;
 const window=ordered.slice(start).slice(-20),games=new Set(window.map(r=>r.gameId)),peers=new Map();
 for(const r of rows){
  if(r.date>=asOf||r.team!==last.team||r.playerKey===last.playerKey||!games.has(r.gameId)||r.role!=='SKATER')continue;
  const p=peers.get(r.playerKey)??new Set();p.add(r.gameId);peers.set(r.playerKey,p);
 }
 const summarize=b=>{
  const n=b.length,seconds=b.reduce((s,r)=>s+r.seconds,0),sum=b.reduce((s,r)=>s+r.stats[stat],0);
  return {games:n,average:n>=5?sum/n:null,minutes:n>=5?seconds/60/n:null,per60:n>=5&&seconds>0?sum*3600/seconds:null,above:n>=5?b.filter(r=>r.stats[stat]>line).length:null,below:n>=5?b.filter(r=>r.stats[stat]<line).length:null,push:n>=5?b.filter(r=>r.stats[stat]===line).length:null};
 };
 const teammates=[...peers].filter(([,g])=>g.size>=5).sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0])).map(([playerKey,g])=>{
  const together=summarize(window.filter(r=>g.has(r.gameId))),unobserved=summarize(window.filter(r=>!g.has(r.gameId)));
  return {playerKey,together,unobserved,absenceVerified:false,contrast: together.average!==null&&unobserved.average!==null?{production:unobserved.average-together.average,minutes:unobserved.minutes-together.minutes,per60:unobserved.per60-together.per60,kind:'OBSERVED_VS_UNOBSERVED_NOT_INJURY_EFFECT'}:null};
 });
 return {...base,status:window.length>=5?'DESCRIPTIVE_COAPPEARANCE':'INSUFFICIENT_HISTORY',windowGames:window.length,teammates,limitations:['Unobserved teammate rows may indicate missing or quarantined data, trades, scratches or other causes.','No injury or absence is inferred.','Co-appearance contrasts are not causal or predictive.']};
}
module.exports={personnel};
