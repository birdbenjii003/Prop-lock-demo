'use strict';
const assert=require('node:assert/strict');
const {NBA_STATS}=require('./nba-history-foundation');
const names=Object.keys(NBA_STATS);
function summarize(readiness,grading,history){
 assert.ok(history.games>0&&history.players>0&&history.requests===0);
 assert.equal(grading.status,'SYNTHETIC_LINE_RESULT_COMPARISON_VALIDATED');
 assert.equal(grading.verifiedMarket,false);assert.equal(grading.calibrationReady,false);
 assert.equal(readiness.productionEnabled,false);assert.equal(readiness.foundationComplete,false);
 const stats={};
 for(const stat of names){
  const s=readiness.stats[stat],g=grading.stats[stat];assert.ok(s&&g);
  assert.ok(s.reports>=s.deepDiveReady&&s.deepDiveReady>=s.opponentTeamReady&&s.deepDiveReady>=s.traitPeerReady);
  assert.equal(g.cases,grading.appearances*2);
  stats[stat]={reports:s.reports,ownHistory:s.deepDiveReady,conditionalScenarios:s.conditionalScenariosReady,opponentTeam:s.opponentTeamReady,strictPeers:s.traitPeerReady,headToHead:s.headToHeadReady,observedRange:s.observedRangeReady,shootingVolume:s.shootingVolumeReady,allThreeEvidence:s.allThreeEvidenceReady,syntheticResultCases:g.cases,rangeAudit:readiness.rangeStatus[stat]};
 }
 return {history,population:readiness.population,reportCount:Object.values(stats).reduce((n,s)=>n+s.reports,0),syntheticResultComparisons:grading.comparisons,stats};
}
function decision(current,prior){
 const all=(s,p)=>names.every(k=>p(s.stats[k]));
 const bounded=all(current,s=>s.ownHistory>0&&s.conditionalScenarios>0&&s.syntheticResultCases>0)&&all(prior,s=>s.ownHistory>0&&s.conditionalScenarios>0&&s.syntheticResultCases>0);
 const sourceCoverage=all(current,s=>s.opponentTeam>0);
 const peerCoverage=all(current,s=>s.strictPeers>0);
 const gates=[
  {id:'HISTORY_IDENTITY',status:'BOUNDED_VALIDATED',note:'Accepted final box scores and exact IDs in selected season samples.'},
  {id:'DEEP_DIVE',status:bounded?'BOUNDED_DESCRIPTIVE_VALIDATED':'INSUFFICIENT_EVIDENCE',note:'Observed usage, historical line comparison and conflict flags; not forecast probabilities.'},
  {id:'SCENARIOS',status:bounded?'CONDITIONAL_ONLY_VALIDATED':'INSUFFICIENT_EVIDENCE',note:'Historical workload and hypothetical minutes, not verified live rotation.'},
  {id:'OPPONENT_TEAM_CONTEXT',status:sourceCoverage?'BOUNDED_DESCRIPTIVE_VALIDATED':'SPARSE_EVIDENCE',note:'Reconciled source team stats; current-season coverage is not universal.'},
  {id:'COMPARABLE_PLAYERS',status:peerCoverage?'BOUNDED_DESCRIPTIVE_VALIDATED':'SPARSE_EVIDENCE',note:'15 appearances, 5 players and 5 games gate unchanged; no automatic adjustments.'},
  {id:'HISTORICAL_RESULT_COMPARISON',status:'SYNTHETIC_ONLY_VALIDATED',note:'Whole/half-line comparison, not authenticated sportsbook settlement.'},
  {id:'CURRENT_ROSTER_AVAILABILITY',status:'LIVE_NOT_RECHECKED',note:'Prior live roster probes demonstrated membership, not injuries or confirmed starters.'},
  {id:'FULL_SEASON_AND_CONFERENCE_COVERAGE',status:'UNVERIFIED',note:'Neither selected season sample proves full coverage.'},
  {id:'LIVE_MARKET',status:'UNVERIFIED',note:'No authenticated pregame line or capture time.'},
  {id:'INDEPENDENT_CALIBRATION',status:'UNVERIFIED',note:'Historical ranges and paired studies are descriptive, not independent probabilities.'}
 ];
 return {status:bounded?'BOUNDED_DESCRIPTIVE_RESEARCH_VALIDATED':'RESEARCH_EVIDENCE_INCOMPLETE',boundedDescriptiveResearch:bounded,foundationComplete:false,productionEnabled:false,automaticProjectionEnabled:false,recommendation:bounded?'PROCEED_TO_NCAAF_FOUNDATION_KEEP_NCAAB_BOUNDED':'RESOLVE_NCAAB_CORE_EVIDENCE_FIRST',gates,remaining:['Broaden current-season opponent and peer samples based on actual research demand.','Verify independent market capture and injury/rotation source where available.','Validate on independent held-out seasons before enabling calibrated projections.','Integrate into the actual user-facing research platform and validate end-to-end.']};
}
async function main(){
 const {loadCache}=require('./ncaab-current-cache-research.cjs'),{batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),{readiness}=require('./ncaab-readiness-audit.cjs'),{audit:grade}=require('./ncaab-result-grade-audit.cjs');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),season=Number(today.slice(0,4))+(Number(today.slice(5,7))>=8?1:0);
 const c=loadCache({season}),p=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(p.report.status,'BOUNDED_HISTORY_READY');assert.equal(p.report.completed,512);
 const current=summarize(readiness(c.rows,c.teamEvidence),grade(c.rows),{season,games:c.games.length,teams:new Set(c.rows.map(r=>r.team)).size,players:new Set(c.rows.map(r=>r.playerKey)).size,appearances:c.rows.length,withheld:c.withheld.length,requests:0});
 const prior=summarize(readiness(p.rows,p.teamEvidence),grade(p.rows),{season:2026,games:p.report.completed,teams:p.report.teams,players:p.report.players,appearances:p.rows.length,requests:p.report.requests});
 console.log('NCAAB_FOUNDATION_STATUS',JSON.stringify({...decision(current,prior),current,prior,requests:0}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={summarize,decision};
