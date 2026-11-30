'use strict';
// Provider-neutral normalized completed-game contract; no NFL dependencies.
const NBA_STATS={Points:r=>r.points,Rebounds:r=>r.rebounds,Assists:r=>r.assists,'Three Pointers Made':r=>r.threes,Steals:r=>r.steals,Blocks:r=>r.blocks,Turnovers:r=>r.turnovers,'Points + Rebounds + Assists':r=>r.points+r.rebounds+r.assists,'Points + Rebounds':r=>r.points+r.rebounds,'Points + Assists':r=>r.points+r.assists,'Rebounds + Assists':r=>r.rebounds+r.assists};
const NBA_TEAMS=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
function nbaHistoryFoundation(rows){
 const groups=new Map(),seen=new Map(),duplicates=new Set(),issues={invalid:0,duplicate:0,nonparticipation:0};
 if(!Array.isArray(rows))return {status:'INVALID_INPUT',profiles:[],issues};
 const counts=['points','rebounds','assists','threes','steals','blocks','turnovers'];
 for(const r of rows){
  if(!r||typeof r.playerId!=='string'||!/^\d+$/.test(r.playerId)||typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||typeof r.name!=='string'||!r.name.trim()||!NBA_TEAMS.has(r.team)||!NBA_TEAMS.has(r.opponent)||r.team===r.opponent||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||r.completed!==true||!Number.isFinite(r.minutes)||r.minutes<0||r.minutes>100||!counts.every(k=>Number.isInteger(r[k])&&r[k]>=0)||r.threes*3>r.points){issues.invalid++;continue;}
  if(r.minutes===0){issues.nonparticipation++;continue;}
  const key=r.playerId+':'+r.gameId;
  if(seen.has(key)){duplicates.add(key);issues.duplicate++;}
  else seen.set(key,r);
 }
 for(const [key,r] of seen){
  if(duplicates.has(key))continue;
  if(!groups.has(r.playerId))groups.set(r.playerId,[]);
  groups.get(r.playerId).push(r);
 }
 const profiles=[];
 for(const [playerId,records] of groups){
  records.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
  const latest=records.at(-1);
  for(const [stat,read] of Object.entries(NBA_STATS)){
   profiles.push({sport:'NBA',source:'historical',playerKey:'nba:'+playerId,name:latest.name,team:latest.team,stat,records:records.map(r=>({gameId:r.gameId,date:r.date,team:r.team,opp:r.opponent,minutes:r.minutes,value:read(r)}))});
  }
 }
 return {status:profiles.length?'NORMALIZED_HISTORY':'NO_ELIGIBLE_HISTORY',profiles,issues,acceptedGames:[...groups.values()].reduce((s,r)=>s+r.length,0)};
}
if(typeof module!=='undefined')module.exports={nbaHistoryFoundation,NBA_STATS};
