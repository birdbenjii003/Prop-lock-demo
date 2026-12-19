'use strict';
const assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {createResearch}=require('./ncaab-research.cjs');
const {buildOpponentIndex,opponentContext}=require('./ncaab-opponent-context.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
async function main(){
 const {report,rows,teamEvidence}=await batch({offline:true,target:448,dates:DENSE_DATES});
 assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);assert.equal(teamEvidence.size,report.completed);
 const index=buildOpponentIndex(rows,teamEvidence),results={};
 for(const [team,games] of index)for(const stat of Object.keys(NBA_STATS)){
  const q=opponentContext(index,team,stat,'2026-01-27'),eligible=games.filter(g=>g.date<'2026-01-27'&&g.sourceAllowed[stat]&&g.sourceProduced[stat]);
  const x=results[stat]??={teams:0,ready:0,pairedGames:0};x.teams++;x.pairedGames+=eligible.length;assert.equal(q.sourceTeamContext.all.games,eligible.length);
  if(eligible.length>=5){x.ready++;assert.ok(Math.abs(q.sourceTeamContext.all.allowed.average-eligible.reduce((s,g)=>s+g.sourceAllowed[stat].value,0)/eligible.length)<1e-10);}else assert.equal(q.sourceTeamContext.all.allowed,null);
 }
 const r=rows.find(r=>r.date<'2026-01-27'&&(index.get(r.opponent)??[]).filter(g=>g.date<'2026-01-27').length>=5);
 assert.ok(r);const engine=createResearch(rows,{teamEvidence});
 // Use the actual latest historical team to avoid testing an invalid opponent identity.
 const latest=rows.filter(x=>x.playerKey===r.playerKey&&x.date<'2026-01-27').sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 const opp=latest.team===r.opponent?latest.opponent:r.opponent;
 const q=engine.run({playerKey:r.playerKey,stat:'Points',line:10,opponent:opp,asOf:'2026-01-27'});
 assert.ok(q.traitMatch?.opponentGameContext?.sourceTeamContext);assert.equal(q.projection_enabled,false);
 assert.equal(Object.keys(results).length,11);
 console.log('NCAAB_SOURCE_TEAM_CONTEXT_AUDIT',JSON.stringify({results,teamEvidenceGames:teamEvidence.size,requests:0,productionEnabled:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
