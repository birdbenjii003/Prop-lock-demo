'use strict';
const assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const {buildOpponentIndex,opponentContext}=require('./ncaab-opponent-context.cjs');
function audit(rows){
 const index=buildOpponentIndex(rows),byGame=new Map(),byPlayer=new Map();
 for(const r of rows){const a=byGame.get(r.gameId)??[];a.push(r);byGame.set(r.gameId,a);const p=byPlayer.get(r.playerKey)??[];p.push(r);byPlayer.set(r.playerKey,p);}
 let teamGames=0;
 for(const [team,games] of index)for(const g of games){teamGames++;const a=byGame.get(g.gameId).filter(r=>r.team===team),b=byGame.get(g.gameId).filter(r=>r.opponent===team);assert.ok(a.length>=5&&b.length>=5);assert.equal(g.date,a[0].date);
  for(const [stat,read] of Object.entries(NBA_STATS)){assert.equal(g.produced[stat],a.reduce((s,r)=>s+read(r),0));assert.equal(g.allowed[stat],b.reduce((s,r)=>s+read(r),0));}}
 const stats={};for(const history of byPlayer.values()){
  history.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));const target=history.at(-1),prior=history.filter(r=>r.date<target.date);if(prior.length<5||prior.at(-1).team!==target.team)continue;
  for(const stat of Object.keys(NBA_STATS)){const q=opponentContext(index,target.opponent,stat,target.date),observed=(index.get(target.opponent)??[]).filter(r=>r.date<target.date);assert.equal(q.all.games,observed.length);assert.equal(q.officialTeamTotals,false);assert.equal(q.defensiveEfficiency,null);
   const x=stats[stat]??={evaluated:0,ready:0,sparse:0};x.evaluated++;if(observed.length>=5){x.ready++;const expected=observed.reduce((s,r)=>s+r.allowed[stat],0)/observed.length;assert.ok(Math.abs(q.all.allowed.average-expected)<1e-10);}else{x.sparse++;assert.equal(q.all.allowed,null);}
  }
 }
 return {status:'NCAAB_OPPONENT_GAME_CONTEXT_AUDIT',teamGames,indexedGames:new Set([...index.values()].flatMap(gs=>gs.map(g=>g.gameId))).size,teams:index.size,stats,officialTeamTotals:false,productionEnabled:false};
}
async function main(){const {report,rows}=await batch({offline:true,target:448,dates:DENSE_DATES});assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);const q=audit(rows);assert.ok(q.indexedGames>0);assert.equal(Object.keys(q.stats).length,11);console.log('NCAAB_OPPONENT_GAME_CONTEXT_AUDIT',JSON.stringify({...q,requests:report.requests}));}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});module.exports={audit};
