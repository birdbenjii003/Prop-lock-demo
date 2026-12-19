'use strict';
const assert=require('node:assert/strict');
const {createWorkspace,METHODS}=require('./ncaab-research-workspace.cjs');
const {createResearch}=require('./ncaab-research.cjs');
const {loadCache,latestEligible}=require('./ncaab-current-cache-research.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
function audit(rows,teamEvidence){
 const targets=latestEligible(rows);assert.ok(targets.length>0);const w=createWorkspace({rows,teamEvidence}),direct=createResearch(rows,{teamEvidence}),selected=new Set([targets[0],targets[Math.floor(targets.length/2)],targets.at(-1)].map(x=>x.target.playerKey));
 const result={players:targets.length,searches:0,combinedReports:0,individualReports:0,sourceReady:0,strictPeersReady:0,stylePeersReady:0};
 for(const {target,prior} of targets){
  const sr=w.search({query:target.playerKey,asOf:target.date});assert.equal(sr.totalMatches,1);assert.equal(sr.players[0].playerKey,target.playerKey);assert.equal(sr.players[0].latestObservedTeam,target.team);assert.equal(sr.players[0].historicalAppearances,prior.length);assert.equal(sr.players[0].verifiedCurrentRoster,false);result.searches++;
  for(const [stat,read] of Object.entries(NBA_STATS)){
   const line=Math.floor(prior.reduce((a,r)=>a+read(r),0)/prior.length)+.5,input={playerKey:target.playerKey,stat,line,asOf:target.date,opponent:target.opponent,customMinutes:25};
   const q=w.run(input);assert.equal(q.projection_enabled,false);assert.equal(q.marketLineVerified,false);assert.equal(q.calibrationVerified,false);assert.ok(q.report.deepDive&&q.report.scenarios&&q.report.traitMatch);
   assert.equal(q.report.deepDive.historicalTeam,target.team);assert.equal(q.report.line,line);assert.equal(q.report.traitMatch.opponent,target.opponent);assert.equal(q.report.evidenceDependence.combinedScore,null);
   result.combinedReports++;const t=q.report.traitMatch;result.sourceReady+=Number(t.opponentGameContext.sourceTeamContext.all.games>=5);result.strictPeersReady+=Number(t.peerSample.average!==null);result.stylePeersReady+=Number(t.upgradedEvidence.stylePeers.average!==null);
   if(selected.has(target.playerKey)){assert.deepEqual(q.report,direct.run(input));for(const [method,label] of Object.entries(METHODS)){const one=w.run({...input,method});assert.equal(one.projection_enabled,false);assert.deepEqual(one.detail,q.report[method]);assert.deepEqual(one.references,q.report.references.filter(r=>r.method===label));result.individualReports++;}}
  }
 }
 return result;
}
async function main(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),season=Number(today.slice(0,4))+(Number(today.slice(5,7))>=8?1:0);
 const c=loadCache({season}),{batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),p=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(p.report.status,'BOUNDED_HISTORY_READY');assert.equal(p.report.requests,0);
 console.log('NCAAB_WORKSPACE_AUDIT',JSON.stringify({status:'BOUNDED_RESEARCH_WORKSPACE_VALIDATED',current:{games:c.games.length,...audit(c.rows,c.teamEvidence)},prior:{games:p.report.completed,...audit(p.rows,p.teamEvidence)},requests:0,predictionsEnabled:false,calibrationPerformed:false,browserIntegration:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={audit};
