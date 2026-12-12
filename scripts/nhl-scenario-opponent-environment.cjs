'use strict';
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Team-level goalie-facing shot volume, not measured pace or player-specific traits.
function opponentEnvironment(rows,{opponent,asOf}){
 const base={productionEnabled:false,adjustment:null,upcomingVerified:false};
 if(opponent==null)return {...base,status:'OPPONENT_UNAVAILABLE',games:0};
 const games=new Map();
 for(const r of rows){
  if(r.role!=='GOALIE'||r.date>=asOf||(r.team!==opponent&&r.opp!==opponent))continue;
  const g=games.get(r.gameId)??[];g.push(r);games.set(r.gameId,g);
 }
 function side(g){
  if(!g.length||new Set(g.map(r=>r.playerKey)).size!==g.length||g.filter(r=>r.goalieRole==='STARTER').length!==1||g.some(r=>!['STARTER','RELIEVER'].includes(r.goalieRole)||!Number.isInteger(r.seconds)||r.seconds<=0||!Number.isInteger(r.stats.shotsAgainst)||r.stats.shotsAgainst<0||!Number.isInteger(r.stats.goalsAgainst)||r.stats.goalsAgainst<0||!Number.isInteger(r.stats.saves)||r.stats.saves<0||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst))return null;
  const seconds=g.reduce((s,r)=>s+r.seconds,0);
  if(seconds<3300||seconds>3900)return null;
  return {shots:g.reduce((s,r)=>s+r.stats.shotsAgainst,0),goals:g.reduce((s,r)=>s+r.stats.goalsAgainst,0)};
 }
 const accepted=[];let rejected=0;
 for(const [gameId,g] of games){
  const own=g.filter(r=>r.team===opponent),other=g.filter(r=>r.opp===opponent),a=side(own),b=side(other);
  if(!a||!b||new Set(g.map(r=>r.date)).size!==1||new Set(own.map(r=>r.opp)).size!==1||new Set(other.map(r=>r.team)).size!==1||own[0].opp!==other[0].team||g.some(r=>!['home','away'].includes(r.venueSide))||new Set(own.map(r=>r.venueSide)).size!==1||new Set(other.map(r=>r.venueSide)).size!==1||own[0].venueSide===other[0].venueSide){rejected++;continue;}
  accepted.push({gameId,date:g[0].date,venue:own[0].venueSide,shotsAllowed:a.shots,shotsGenerated:b.shots,combinedShots:a.shots+b.shots,goalsAllowed:a.goals,goalsGenerated:b.goals});
 }
 accepted.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 function summarize(a){
  return {games:a.length,distribution:a.length>=5?Object.fromEntries(['shotsAllowed','shotsGenerated','combinedShots','goalsAllowed','goalsGenerated'].map(k=>[k,describe(a.map(r=>r[k]))])):null};
 }
 const recent=accepted.slice(-10);
 return {...base,status:accepted.length>=5?'DESCRIPTIVE_OPPONENT_ENVIRONMENT':'INSUFFICIENT_TEAM_GAMES',games:accepted.length,rejectedGames:rejected,all:summarize(accepted),recent:summarize(recent),home:summarize(accepted.filter(r=>r.venue==='home')),away:summarize(accepted.filter(r=>r.venue==='away')),limitations:['Goalie-facing shots exclude empty-net shots.','Combined shots are a volume proxy, not measured pace or defensive pressure.','Coverage is limited to accepted historical records; complete games are not independently verified.','No player adjustment or upcoming game prediction.']};
}
module.exports={opponentEnvironment};
