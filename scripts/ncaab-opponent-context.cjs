'use strict';
const {NBA_STATS}=require('./nba-history-foundation');
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function buildOpponentIndex(rows){
 const groups=new Map(),index=new Map();
 for(const r of rows){const a=groups.get(r.gameId)??[];a.push(r);groups.set(r.gameId,a);}
 for(const [gameId,game] of groups){
  const teams=[...new Set(game.map(r=>r.team))];
  if(teams.length!==2||new Set(game.map(r=>r.date)).size!==1)continue;
  const a=game.filter(r=>r.team===teams[0]),b=game.filter(r=>r.team===teams[1]);
  if(a.length<5||b.length<5||a.some(r=>r.opponent!==teams[1])||b.some(r=>r.opponent!==teams[0]))continue;
  if(new Set(a.map(r=>r.venueSide)).size!==1||new Set(b.map(r=>r.venueSide)).size!==1||!['home','away'].includes(a[0].venueSide)||!['home','away'].includes(b[0].venueSide)||a[0].venueSide===b[0].venueSide)continue;
  const totals=xs=>Object.fromEntries(Object.entries(NBA_STATS).map(([stat,read])=>[stat,xs.reduce((sum,r)=>sum+read(r),0)]));
  const av=totals(a),bv=totals(b);
  for(const [own,other,ownRows,otherRows,team] of [[av,bv,a,b,teams[0]],[bv,av,b,a,teams[1]]]){
   const list=index.get(team)??[];list.push({gameId,date:game[0].date,venue:ownRows[0].venueSide,produced:own,allowed:other,ownPlayers:ownRows.length,opposingPlayers:otherRows.length});index.set(team,list);
  }
 }
 for(const a of index.values())a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
 return index;
}
function opponentContext(index,opponent,stat,asOf){
 if(opponent===null)return {status:'OPPONENT_UNAVAILABLE',opponent:null,stat,all:null,recent5:null,home:null,away:null,officialTeamTotals:false,defensiveEfficiency:null};
 const games=(index.get(opponent)??[]).filter(r=>r.date<asOf);
 const summary=a=>{
  const n=a.length,ready=n>=5;
  const summarize=key=>{const v=a.map(r=>r[key][stat]).sort((x,y)=>x-y);return ready?{average:mean(v),min:v[0],max:v.at(-1)}:null;};
  return {games:n,status:ready?'OBSERVED_PLAYER_TOTALS':'INSUFFICIENT_GAME_SAMPLE',allowed:summarize('allowed'),produced:summarize('produced'),meanOpposingPlayers:n?mean(a.map(r=>r.opposingPlayers)):null};
 };
 return {status:games.length>=5?'OBSERVED_OPPONENT_GAME_CONTEXT':'INSUFFICIENT_GAME_SAMPLE',opponent,stat,all:summary(games),recent5:summary(games.slice(-5)),home:summary(games.filter(r=>r.venue==='home')),away:summary(games.filter(r=>r.venue==='away')),officialTeamTotals:false,defensiveEfficiency:null,kind:'SUM_OF_ACCEPTED_PLAYER_ROWS_PER_GAME_NOT_OFFICIAL_TEAM_TOTALS',limitations:['May omit withheld player rows and team-only stats. Not verified full team totals, pace, or defensive efficiency.','Observed games are a selected historical sample; no automatic adjustment.']};
}
module.exports={buildOpponentIndex,opponentContext};
