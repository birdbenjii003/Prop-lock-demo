'use strict';
const {NBA_STATS}=require('./nba-history-foundation');
const {calendarSplits}=require('./ncaab-calendar-context.cjs');
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function buildOpponentIndex(rows,teamEvidence=new Map()){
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
  const same=key=>game.every(r=>r[key]===game[0][key])?game[0][key]:null;
  const evidence=teamEvidence instanceof Map?teamEvidence.get(gameId):null;
  const source=(team,observed)=>{
   const ts=evidence?.date===game[0].date&&evidence.status==='RECONCILED'&&Array.isArray(evidence.teams)&&evidence.teams.length===2?evidence.teams.filter(t=>t.team===team):[];
   if(ts.length!==1)return {};
   return Object.fromEntries(Object.keys(NBA_STATS).flatMap(stat=>{
    const c=ts[0].checks?.[stat];return c&&['MATCH','DIFFERENCE'].includes(c.status)&&c.observed===observed[stat]&&Number.isSafeInteger(c.source)&&c.source>=0&&(!ts[0].scoreConflict||!stat.includes('Points'))?[[stat,{value:c.source,status:c.status,...(ts[0].sourceKind==='SCHOOL_CONFERENCE_BOX'?{sourceKind:ts[0].sourceKind,sourceUrls:ts[0].sourceUrls,sourceField:c.sourceField}:{})}]]:[];
   }));
  };
  const as=source(teams[0],av),bs=source(teams[1],bv);
  for(const [own,other,ownRows,otherRows,team] of [[av,bv,a,b,teams[0]],[bv,av,b,a,teams[1]]]){
   const list=index.get(team)??[];list.push({gameId,opponent:otherRows[0].team,date:game[0].date,start:same('start'),neutralSite:same('neutralSite'),venueSide:ownRows[0].venueSide,venue:ownRows[0].venueSide,produced:own,allowed:other,sourceProduced:team===teams[0]?as:bs,sourceAllowed:team===teams[0]?bs:as,ownPlayers:ownRows.length,opposingPlayers:otherRows.length});index.set(team,list);
  }
 }
 for(const a of index.values())a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
 return index;
}
function opponentContext(index,opponent,stat,asOf){
 if(opponent===null)return {status:'OPPONENT_UNAVAILABLE',opponent:null,stat,all:null,recent5:null,home:null,away:null,officialTeamTotals:false,defensiveEfficiency:null,sourceTeamContext:null};
 const games=(index.get(opponent)??[]).filter(r=>r.date<asOf);
 const summary=a=>{
  const n=a.length,ready=n>=5;
  const summarize=key=>{const v=a.map(r=>r[key][stat]).sort((x,y)=>x-y);return ready?{average:mean(v),min:v[0],max:v.at(-1)}:null;};
  return {games:n,status:ready?'OBSERVED_PLAYER_TOTALS':'INSUFFICIENT_GAME_SAMPLE',allowed:summarize('allowed'),produced:summarize('produced'),meanOpposingPlayers:n?mean(a.map(r=>r.opposingPlayers)):null};
 };
 const schoolSources=[...new Set(games.flatMap(g=>[g.sourceProduced?.[stat],g.sourceAllowed?.[stat]].flatMap(s=>s?.sourceKind==='SCHOOL_CONFERENCE_BOX'?(s.sourceUrls??[]):[])))];
 const sourceSummary=a=>{
  const eligible=a.filter(g=>g.sourceProduced?.[stat]&&g.sourceAllowed?.[stat]);
  const n=eligible.length,calc=key=>{const v=eligible.map(g=>g[key][stat].value).sort((x,y)=>x-y);return n>=5?{average:mean(v),min:v[0],max:v.at(-1)}:null;};
  return {games:n,totalCandidateGames:a.length,status:n>=5?'SOURCE_TEAM_BOX_SCORE':'INSUFFICIENT_SOURCE_SAMPLE',allowed:calc('sourceAllowed'),produced:calc('sourceProduced'),allowedDifferences:eligible.filter(g=>g.sourceAllowed[stat].status==='DIFFERENCE').length,producedDifferences:eligible.filter(g=>g.sourceProduced[stat].status==='DIFFERENCE').length};
 };
 return {status:games.length>=5?'OBSERVED_OPPONENT_GAME_CONTEXT':'INSUFFICIENT_GAME_SAMPLE',opponent,stat,all:summary(games),recent5:summary(games.slice(-5)),home:summary(games.filter(r=>r.venue==='home')),away:summary(games.filter(r=>r.venue==='away')),officialTeamTotals:false,defensiveEfficiency:null,sourceTeamContext:{kind:schoolSources.length?'ESPN_AND_SCHOOL_REPORTED_TEAM_STATS_SEPARATE_FROM_PLAYER_SUMS':'ESPN_REPORTED_TEAM_STATS_SEPARATE_FROM_PLAYER_SUMS',...(schoolSources.length?{schoolBoxSources:schoolSources}:{}),all:sourceSummary(games),recent5:sourceSummary(games.slice(-5)),home:sourceSummary(games.filter(r=>r.venue==='home')),away:sourceSummary(games.filter(r=>r.venue==='away')),calendar:calendarSplits(games,sourceSummary),turnoverField:stat==='Turnovers'?(schoolSources.length?'ESPN turnovers (not totalTurnovers); school total minus explicitly reported team-only turnovers':'turnovers (not totalTurnovers)'):null,automaticAdjustment:null},kind:'SUM_OF_ACCEPTED_PLAYER_ROWS_PER_GAME_NOT_OFFICIAL_TEAM_TOTALS',limitations:['May omit withheld player rows and team-only stats. Not verified full team totals, pace, or defensive efficiency.','Observed games are a selected historical sample; no automatic adjustment.']};
}
module.exports={buildOpponentIndex,opponentContext};
