'use strict';
const {NBA_STATS}=require('./nba-history-foundation');
const integer=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=300?x:typeof x==='string'&&/^\d{1,3}$/.test(x)&&Number(x)<=300?Number(x):null;
const made=x=>{const m=typeof x==='string'&&x.match(/^(\d{1,3})-(\d{1,3})$/);return m&&Number(m[1])<=Number(m[2])&&Number(m[2])<=300?Number(m[1]):null;};
const fields={rebounds:'totalRebounds',assists:'assists',threes:'threePointFieldGoalsMade-threePointFieldGoalsAttempted',steals:'steals',blocks:'blocks',turnovers:'turnovers'};
function reconcile(raw,rows){
 const gameId=rows[0]?.gameId,teams=[...new Set(rows.map(r=>r.team))],c=raw?.header?.competitions;
 if(!gameId||teams.length!==2||rows.some(r=>r.gameId!==gameId||r.date!==rows[0].date)||raw?.header?.id!==gameId||!Array.isArray(c)||c.length!==1||c[0].id!==gameId||c[0].status?.type?.completed!==true||c[0].status?.type?.name!=='STATUS_FINAL'||!Array.isArray(c[0].competitors)||c[0].competitors.length!==2||!teams.every(t=>c[0].competitors.filter(x=>x.team?.id===t).length===1))return {status:'INVALID_GAME_IDENTITY',teams:[]};
 const out=[];
 for(const team of teams){
  const own=rows.filter(r=>r.team===team),other=teams.find(t=>t!==team),header=c[0].competitors.find(x=>x.team.id===team);
  if(own.some(r=>r.opponent!==other||r.venueSide!==header.homeAway)||!['home','away'].includes(header.homeAway)||new Set(own.map(r=>r.playerKey)).size!==own.length||!own.every(r=>Object.keys(fields).concat('points').every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)))return {status:'INVALID_PLAYER_IDENTITY',teams:[]};
  const sources=Array.isArray(raw?.boxscore?.teams)?raw.boxscore.teams.filter(t=>t.team?.id===team):[];
  const stats=sources.length===1&&Array.isArray(sources[0].statistics)?sources[0].statistics:[];
  const read=(key,parser)=>{const a=stats.filter(s=>s.name===key);return a.length===1?parser(a[0].displayValue):null;};
  const score=integer(header.score);
  const periods=Array.isArray(header.linescores)&&header.linescores.length>=2?header.linescores.map(x=>integer(x.displayValue)):null;
  const scoreConflict=score!==null&&periods?.every(x=>x!==null)&&periods.reduce((s,x)=>s+x,0)!==score;
  const official={points:scoreConflict?null:score};
  for(const [key,name] of Object.entries(fields))official[key]=read(name,key==='threes'?made:integer);
  const observed=Object.fromEntries(Object.keys(official).map(k=>[k,own.reduce((s,r)=>s+r[k],0)]));
  const components={Points:['points'],Rebounds:['rebounds'],Assists:['assists'],'Three Pointers Made':['threes'],Steals:['steals'],Blocks:['blocks'],Turnovers:['turnovers'],'Points + Rebounds + Assists':['points','rebounds','assists'],'Points + Rebounds':['points','rebounds'],'Points + Assists':['points','assists'],'Rebounds + Assists':['rebounds','assists']};
  const checks={};
  for(const [stat,keys] of Object.entries(components)){
   const available=keys.every(k=>official[k]!==null),match=available&&keys.every(k=>observed[k]===official[k]);
   checks[stat]={status:available?(match?'MATCH':'DIFFERENCE'):'SOURCE_UNAVAILABLE',observed:NBA_STATS[stat](observed),source:available?NBA_STATS[stat](official):null};
  }
  out.push({team,scoreConflict:!!scoreConflict,checks,sourceKeys:[...new Set(stats.map(s=>s.name).filter(x=>typeof x==='string'))].sort()});
 }
 return {status:'RECONCILED',teams:out};
}
module.exports={reconcile};
