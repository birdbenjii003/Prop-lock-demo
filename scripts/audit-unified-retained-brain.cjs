'use strict';
// Single-process acceptance, using real archives, no network once loaded.
const assert=require('node:assert/strict');
const {SPORTS,METHODS}=require('./research-evidence-gateway.cjs');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {load,choose}=require('./multisport-retained-audit.cjs');
const gates=r=>{
 assert.equal(r.projection_enabled,false);
 assert.equal(r.marketLineVerified,false);
 assert.equal(r.calibrationVerified,false);
 assert.equal(r.combinedScore,null);
 assert.equal(r.overProbability,null);
 assert.equal(r.underProbability,null);
};
async function verify({loader=load,open=openRetainedBrain}={}){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const snapshots=new Map();
 // Each archive is loaded once. A missing source is a failed six-sport gate.
 for(const sport of SPORTS){
  try{snapshots.set(sport,await loader(sport));}
  catch(e){console.log('UNIFIED_SOURCE_ERROR',JSON.stringify({sport,reason:e.code??'SOURCE_READ_FAILED'}));throw e;}
 }
 const session=await open({}, {loader:async sport=>snapshots.get(sport)});
 assert.equal(session.status,'HISTORICAL_SESSION_OPEN');
 assert.equal(session.coverage.length,SPORTS.length);
 console.log('UNIFIED_BRAIN_SOURCE_COVERAGE',JSON.stringify(session.coverage));
 assert.deepEqual(session.coverage.map(c=>c.sport),SPORTS);
 assert.ok(session.coverage.every(c=>c.status==='ARCHIVE_LOADED_UNVERIFIED'),'A six-sport source is unavailable');
 const nflScope=session.coverage.find(c=>c.sport==='NFL');
 assert.equal(nflScope.source,'NFLVERSE_CURRENT_PRIVATE_RETAINED');assert.deepEqual(nflScope.latestRetainedWeek,{season:2026,week:15});
 assert.equal(nflScope.currentGames,224);assert.equal(nflScope.currentRows,15504);assert.equal(nflScope.combinedRawRows,69926);
 assert.equal(nflScope.currentTeams,32);assert.equal(nflScope.currentLastDate,'2026-12-21');assert.equal(nflScope.individualSnapsVerified,false);
 const collegeScope=session.coverage.find(c=>c.sport==='NCAAB');
 assert.equal(collegeScope.source,'SPORTSDATAVERSE_ESPN_NCAAB_TWO_SEASON_PRIVATE_RETAINED');
 assert.equal(collegeScope.games,9057);assert.equal(collegeScope.bulkRows,187927);assert.equal(collegeScope.preservedCachedGames,935);assert.equal(collegeScope.preservedCachedRows,20102);
 assert.equal(collegeScope.latestRetainedPreCutoffDate,'2026-12-23');assert.equal(collegeScope.currentSeasonGames,2757);assert.equal(collegeScope.priorSeasonGames,6300);assert.equal(collegeScope.withheldTeamBoxGames,0);assert.equal(collegeScope.recoveredSchoolTeamBoxGames,2);assert.equal(collegeScope.recoveredPlayerRows,48);assert.equal(collegeScope.sourceRows,187980);
 const ncaafScope=session.coverage.find(c=>c.sport==='NCAAF'),nhlScope=session.coverage.find(c=>c.sport==='NHL');
 assert.equal(ncaafScope.source,'RETAINED_NCAAF_THREE_SEASON_PRIVATE_RESEARCH_ARCHIVE');
 assert.equal(ncaafScope.sourceRows,154200);assert.equal(ncaafScope.games,2276);
 assert.equal(ncaafScope.historicalGames,1328);assert.equal(ncaafScope.currentGames,948);assert.equal(ncaafScope.currentRows,65157);
 assert.equal(ncaafScope.latestRetainedPreCutoffDate,'2026-12-26');assert.equal(ncaafScope.sourceTier,'CURRENT_PRIVATE_ARCHIVE');
 assert.equal(ncaafScope.defensiveRoleRows,4541);assert.equal(ncaafScope.schoolCoverage.rows,713);
 assert.deepEqual(ncaafScope.schoolPublishedComparison,{games:14,matched:237,disagreed:126,notListed:15,noQualifiedSource:335,seasonAgreements:40,seasonDisagreements:57,rawIndependentGameChartAvailable:false,productionSnapUsageReady:false,eligibleForCalibration:false});
 assert.equal(nhlScope.source,'SPORTSDATAVERSE_NHL_CURRENT_HISTORICAL');
 assert.equal(nhlScope.sourceRows,73273);assert.equal(nhlScope.games,1923);
 assert.equal(nhlScope.latestRetainedPreCutoffDate,'2026-12-26');assert.equal(nhlScope.missingTeamRoleSlots,0);
 assert.equal(nhlScope.sourceTier,'PINNED_CURRENT_HISTORICAL');
 assert.equal(nhlScope.traitPeerSource,'VERIFIED_PEER_ARCHIVE');assert.equal(nhlScope.traitPeerRows,49965);
 const search=session.search({query:'a',limit:100});
 assert.equal(search.status,'HISTORICAL_PLAYER_SEARCH');
 assert.equal(search.coverage.length,SPORTS.length);
 assert.ok(search.coverage.every(c=>c.status==='SEARCHED_BOUNDED_HISTORY'&&c.totalMatches>0),'Cross-sport search failed');
 assert.ok(search.totalMatches>=search.players.length);
 const selections=[],results=[];
 for(const sport of SPORTS){
  const scope=session.coverage.find(c=>c.sport===sport);
  const loaded=snapshots.get(sport),snapshot=(Array.isArray(loaded)?loaded:[loaded]).find(x=>x.source===scope.source);
  assert.ok(snapshot,'Selected source scope absent');
  let verified;
  const picked=choose(sport,snapshot.data).sort((a,b)=>b.depth-a.depth);
  for(const {depth,playerKey,stat,line,role,opponent,goalieRole,pitchingRole} of picked.slice(0,12)){
   const q=session.search({sport,query:playerKey});
   const p=q.players?.find(x=>x.playerKey===playerKey);
   if(!p||p.sport!==sport)continue;
   assert.equal(p.verifiedCurrentRoster,false);
   const req={sport,playerKey,stat,line,opponent,...(role?{role}:{}),...(goalieRole?{goalieRole}:{}),...(pitchingRole?{pitchingRole}:{})};
   const r=session.research(req);
   if(r.status==='UNAVAILABLE'||!r.report?.historicalReferences.length)continue;
   gates(r);assert.equal(r.sport,sport);assert.equal(r.report.playerKey,playerKey);assert.equal(r.report.line,line);
   for(const method of Object.keys(METHODS)){
    const m=session.method({...req,method});
    assert.deepEqual(m.detail,r.details[method]);assert.deepEqual(m.methodEvidence,r.report.methods[method]);
    gates(m);
   }
   verified={sport,source:scope.source,stat,role:role??null,depth,methods:3,historicalReferences:r.report.historicalReferences.length,conditionalReferences:r.report.conditionalReferences.length,traitReferences:r.report.methods.traitMatch.references.length};
   selections.push({id:sport,...req});results.push(verified);break;
  }
  assert.ok(verified,'No real three-method report passed in '+sport);
  console.log('UNIFIED_SPORT_RESEARCH_PASS',JSON.stringify(verified));
 }
 const nflCases=[],nfl=snapshots.get('NFL').data.profiles;
 for(const [stat,playerKey] of [['Passing Yards','id:00-0033106'],['Rushing Yards','id:00-0032764'],['Receiving Yards','id:00-0032764'],['Targets','id:00-0032764'],['Carries','id:00-0032764']]){
  const p=nfl.find(x=>x.playerKey===playerKey&&x.stat===stat);assert.ok(p?.records.some(x=>x.season===2025));
  const current=p.records.filter(r=>r.season===2026);assert.equal(current.length,14);assert.equal(current.at(-1).week,15);
  const req={sport:'NFL',playerKey,stat,line:1.5,opponent:current.at(-1).opp},r=session.research(req);
  assert.ok(r.report?.historicalReferences.length);gates(r);
  for(const method of Object.keys(METHODS)){const m=session.method({...req,method});assert.deepEqual(m.detail,r.details[method]);assert.deepEqual(m.methodEvidence,r.report.methods[method]);gates(m);}
  nflCases.push({stat,playerKey,currentDepth:current.length,week:15,methods:3});
 }
 console.log('UNIFIED_NFL_CURRENT_RESEARCH_PASS',JSON.stringify({nflCases,methods:15}));
 const basketball=snapshots.get('NCAAB').data,basketballCases=[];
 const {buildOpponentIndex,opponentContext}=require('./ncaab-opponent-context.cjs');
 const recoveredRows=basketball.rows.filter(r=>['401823003','401928625'].includes(r.gameId));assert.equal(recoveredRows.length,48);
 const recoveredIndex=buildOpponentIndex(recoveredRows,basketball.teamEvidence);
 for(const team of ['2754','130195','2623','2815'])for(const stat of Object.keys(require('./nba-history-foundation').NBA_STATS)){
  const entry=recoveredIndex.get(team)?.[0];assert.ok(entry?.sourceProduced[stat]?.sourceKind==='SCHOOL_CONFERENCE_BOX'&&entry.sourceAllowed[stat]?.sourceKind==='SCHOOL_CONFERENCE_BOX');
  const report=opponentContext(recoveredIndex,team,stat,session.asOf);assert.ok(report.sourceTeamContext.schoolBoxSources.length>=2);assert.equal(report.sourceTeamContext.all.games,1);
 }
 const playerKey='ncaab:espn:4869764',history=basketball.rows.filter(r=>r.playerKey===playerKey).sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
 assert.ok(history.length>=50&&history.some(r=>r.date<'2026-08-01')&&history.filter(r=>r.date>='2026-08-01').length>=10);
 const last=history.at(-1);
 for(const stat of Object.keys(require('./nba-history-foundation').NBA_STATS)){
  const req={sport:'NCAAB',playerKey,stat,line:1.5,opponent:last.opponent},r=session.research(req);
  assert.ok(r.report?.historicalReferences.length);gates(r);
  for(const method of Object.keys(METHODS)){const m=session.method({...req,method});assert.deepEqual(m.detail,r.details[method]);assert.deepEqual(m.methodEvidence,r.report.methods[method]);gates(m);}
  const context=r.details.traitMatch.opponentGameContext?.sourceTeamContext?.all;assert.ok(context?.games>=5,'NCAAB_BULK_OPPONENT_EVIDENCE_MISSING');
  basketballCases.push({stat,depth:history.length,currentDepth:history.filter(r=>r.date>='2026-08-01').length,opponentSourceGames:context.games,methods:3});
 }
 console.log('UNIFIED_NCAAB_CURRENT_RESEARCH_PASS',JSON.stringify({basketballCases,methods:33,rows:basketball.rows.length,games:basketball.games.length}));
 // Verify the new evidence actually survives the Brain adapter, not just cache restore.
 const college=snapshots.get('NCAAF').data,players=new Map();
 for(const r of college.rows){if(!college.schoolSnapEvidence.byPlayer.has(r.playerKey))continue;const a=players.get(r.playerKey)??[];a.push(r);players.set(r.playerKey,a);}
 const currentCases=[];
 for(const [stat,playerKey] of [['Passing Yards','ncaaf:espn:5121169'],['Rushing Yards','ncaaf:espn:5121169'],['Receiving Yards','ncaaf:espn:5069231'],['Total Tackles','ncaaf:espn:4432323'],['Field Goals Made','ncaaf:espn:5150909']]){
  const history=college.rows.filter(r=>r.playerKey===playerKey&&r.date.startsWith('2026-')&&Object.hasOwn(r.stats,stat)).sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
  assert.ok(history.length>=14,'CURRENT_PLAYER_HISTORY_MISSING:'+stat);
  const last=history.at(-1),req={sport:'NCAAF',playerKey,stat,line:1.5,opponent:last.opponent},r=session.research(req);
  assert.ok(r.report?.historicalReferences.length,'CURRENT_RESEARCH_MISSING:'+stat);gates(r);
  assert.ok(session.search({sport:'NCAAF',query:playerKey}).players.some(p=>p.playerKey===playerKey));
  for(const method of Object.keys(METHODS)){const m=session.method({...req,method});assert.deepEqual(m.detail,r.details[method]);assert.deepEqual(m.methodEvidence,r.report.methods[method]);gates(m);}
  if(stat==='Total Tackles'){const d=r.details.deepDive.defensiveUsage;assert.ok(d.historicalDefensiveActions.lastObserved.history.some(h=>h.date.startsWith('2026-')));assert.equal(d.individualSnaps,null);assert.equal(d.snapShare,null);assert.equal(d.currentRoleVerified,false);}
  currentCases.push({stat,playerKey,currentGames:history.length,latestDate:last.date,methods:3});
 }
 console.log('UNIFIED_NCAAF_CURRENT_RESEARCH_PASS',JSON.stringify({currentCases,methods:15}));
 let defensive=null;
 for(const [playerKey,a] of players){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const last=a.at(-1);
  if(last.team!=='228'||!Object.hasOwn(last.stats,'Total Tackles'))continue;
  const req={sport:'NCAAF',playerKey,stat:'Total Tackles',line:1.5,opponent:last.opponent},r=session.research(req),d=r.details?.deepDive?.defensiveUsage;
  if(!d?.schoolReportedSnaps?.games||!d.schoolReportedSnaps.publishedComparison?.matches)continue;
  gates(r);assert.equal(d.individualSnaps,null);assert.equal(d.snapShare,null);
  for(const method of Object.keys(METHODS)){assert.deepEqual(r.details[method].defensiveUsage,d);assert.deepEqual(session.method({...req,method}).detail,r.details[method]);}
  assert.ok(d.schoolReportedSnaps.history.every(x=>!x.eligibleForCalibration&&x.publicGameCountComparison));
  const c=d.schoolReportedSnaps.publishedComparison;assert.equal(c.eligibleForCalibration,false);assert.equal(c.rawIndependentGameChartVerified,false);assert.equal(c.matches+c.disagreements+c.notListed+c.noQualifiedSource,d.schoolReportedSnaps.games);
  defensive={playerKey,schoolGames:d.schoolReportedSnaps.games,publicComparison:c};break;
 }
 assert.ok(defensive,'Verified NCAAF public comparison evidence did not reach Brain reports');
 console.log('UNIFIED_NCAAF_SNAP_COMPARISON_PASS',JSON.stringify({coverage:ncaafScope.schoolPublishedComparison,example:defensive,canonicalSnapRows:0,paidRequests:0}));
 const hockey=snapshots.get('NHL').data;
 const recovered=hockey.rows.filter(r=>r.goalieEventRecovery);assert.equal(recovered.length,32);assert.equal(recovered.filter(r=>r.goalieEventRecovery.nonShotGoalEventId!==null).length,31);
 assert.equal(new Set(hockey.rows.map(r=>r.gameId+':'+r.team+':'+r.role)).size,1923*4);
 for(const e of [recovered.find(r=>r.gameId==='2025020307'),recovered.find(r=>r.gameId==='2026020426'),recovered.find(r=>r.gameId==='2026020349')]){assert.ok(e);const q=session.research({sport:'NHL',playerKey:e.playerKey,role:'GOALIE',goalieRole:'STARTER',stat:'saves',line:25.5,opponent:e.opp});gates(q);assert.ok(q.details.deepDive.goalieSourceReconciliation?.records.some(r=>r.gameId===e.gameId),'Recovered evidence must reach research report');assert.equal(q.details.deepDive.goalieSourceReconciliation.marketSettlementVerified,false);}
 console.log('UNIFIED_NHL_GOALIE_RECOVERY_PASS',JSON.stringify({rows:hockey.rows.length,recovered:recovered.length,teamRoleSlots:1923*4,missingTeamRoleSlots:0,correctedBoxes:2,nonShotGoals:31,marketSettlementVerified:false}));
 const skater=hockey.rows.filter(r=>r.playerKey==='nhl:8475200'&&r.role==='SKATER').sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 assert.ok(skater&&skater.date>='2026-12-01','Missing current NHL peer audit skater');
 const nhlReq={sport:'NHL',playerKey:skater.playerKey,role:'SKATER',stat:'hits',line:1.5,opponent:'14'},nhlReport=session.research(nhlReq),peer=nhlReport.details?.traitMatch?.expandedPeerHistory;
 gates(nhlReport);assert.ok(nhlReport.details.deepDive.all.games>=100);assert.ok(peer?.priorPeerRows>0,'Verified NHL prior-season evidence did not reach Brain reports');
 assert.equal(peer.productionEnabled,false);assert.deepEqual(session.method({...nhlReq,method:'traitMatch'}).detail,nhlReport.details.traitMatch);
 console.log('UNIFIED_LATEST_EVIDENCE_PASS',JSON.stringify({defensive,nhlPeerRows:peer.priorPeerRows,nhlPeerStatus:peer.status}));
 // The mixed scan must preserve sport identity, reproduce individual reports,
 // deduplicate identical requests, and refuse unsupported stats.
 const duplicate={...selections[0],id:'DUPLICATE'},invalid={...selections[0],id:'UNSUPPORTED_STAT',stat:'NOT_A_SUPPORTED_STAT'};
 const scan=session.scan({candidates:[...selections,duplicate,invalid]});
 assert.equal(scan.status,'PARTIAL_SCAN');assert.equal(scan.counts.submitted,8);assert.equal(scan.counts.unavailable,1);assert.equal(scan.counts.uniqueResearchExecutions,7);
 assert.equal(scan.lineSource,'CALLER_SUPPLIED_UNVERIFIED');gates(scan);
 for(const candidate of selections){
  const row=scan.rows.find(r=>r.id===candidate.id);
  assert.equal(row.sport,candidate.sport);assert.equal(row.playerKey,candidate.playerKey);assert.notEqual(row.status,'UNAVAILABLE');
  const {id,...request}=candidate;const direct=session.research(request);
  assert.deepEqual(scan.researches[row.researchIndex].result,direct);
 }
 assert.equal(scan.rows.find(r=>r.id==='DUPLICATE').researchIndex,scan.rows[0].researchIndex);
 assert.equal(scan.rows.find(r=>r.id==='UNSUPPORTED_STAT').status,'UNAVAILABLE');
 assert.equal(session.research({...selections[0],asOf:session.asOf}).reason,'SESSION_CUTOFF_IMMUTABLE');
 const report={status:'SIX_SPORT_HISTORICAL_BRAIN_PASS',sports:results,searchCoverage:search.coverage.map(c=>({sport:c.sport,totalMatches:c.totalMatches})),researchReports:6,individualMethods:18,latestEvidenceChecks:{defensive,currentCases,nflCases,basketballCases,nhlPeerRows:peer.priorPeerRows,nhlPeerStatus:peer.status},scanRows:8,uniqueScanExecutions:7,guardedUnsupportedRows:1,providerRequestsDuringResearch:0,predictionsEnabled:false,marketLinesVerified:false,calibrationPerformed:false};
 console.log('UNIFIED_BRAIN_ACCEPTANCE',JSON.stringify(report));return report;
}
if(require.main===module)verify().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={verify};
