'use strict';
const assert=require('node:assert/strict');
const {createWorkspace,METHOD_LABELS}=require('./ncaaf-research-workspace.cjs');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const {opponentWorkload,defensiveUsage}=require('./ncaaf-defensive-usage-context.cjs');
const {availableFrom}=require('./ncaaf-school-usage-context.cjs');
const {key}=require('./prop-lock-ncaaf-defensive-role-usage-v1.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const isDef=r=>r.categories?.includes('defensive')||r.categories?.includes('interceptions');
const stats=['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive TDs','Defensive Interceptions','Interception Yards','Interception TDs'];
function audit(cache){
 const {rows,games,sourceEvidence,defensiveRoleEvidence:role,schoolSnapEvidence:school}=cache;
 assert.equal(role.status,'VERIFIED_CACHED_SCHOOL_ROLES');assert.equal(role.roles.size,4541);assert.equal(role.conflictingRoleRows,0);
 assert.equal(school.status,'SCHOOL_ARCHIVE_AVAILABLE');assert.deepEqual(school.coverage,{direct:512,shadow:201,rows:713,games:27});
 assert.deepEqual(school.publishedComparisonCoverage,{games:14,matched:237,disagreed:126,notListed:15,noQualifiedSource:335,seasonAgreements:40,seasonDisagreements:57,rawIndependentGameChartAvailable:false,productionSnapUsageReady:false,eligibleForCalibration:false});
 const byGame=new Map(games.map(g=>[g.id,g])),byKey=new Map(rows.map(r=>[key(r),r])),byPlayer=new Map(),yearCounts={},statCounts={};
 assert.equal(byGame.size,games.length);assert.equal(byKey.size,rows.length);
 let roleRows=0,schoolMatched=0,teamPaired=0,defenseRows=0;
 for(const k of role.roles.keys()){assert.ok(byKey.has(k),'ORPHAN_ROLE:'+k);roleRows++;}
 for(const list of school.byPlayer.values())for(const x of list){
  const g=byGame.get(x.gameId);assert.ok(g&&g.date===x.date&&[g.home,g.away].includes(x.team)&&[g.home,g.away].includes(x.opponent),'SCHOOL_GAME_MISMATCH');
  const r=byKey.get(key(x));if(r){assert.equal(r.date,x.date);assert.equal(r.opponent,x.opponent);schoolMatched++;}
  if(x.identityStatus==='SCHOOL_CHART_SNAP_IDENTITY_LINKED')assert.ok(r,'DIRECT_IDENTITY_MISSING');
  assert.equal(x.independentSnapChartVerified,false);assert.equal(x.eligibleForCalibration,false);assert.equal(x.publicGameCountComparison.schoolDefensiveSnaps,x.schoolReportedDefensiveSnaps);assert.equal(x.publicGameCountComparison.rawPffChartVerified,false);assert.equal(x.publicSeasonCountComparison.gameLevelEvidence,false);
 }
 for(const g of games){const y=yearCounts[g.date.slice(0,4)]??={games:0,defensiveRows:0,teamWorkloadRows:0,roleRows:0};y.games++;}
 for(const r of rows){
  const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);
  if(!isDef(r))continue;
  const y=yearCounts[r.date.slice(0,4)];y.defensiveRows++;defenseRows++;
  if(role.roles.has(key(r)))y.roleRows++;
  const volume=opponentWorkload(r,sourceEvidence);if(volume){teamPaired++;y.teamWorkloadRows++;}
  for(const stat of stats){if(!Object.hasOwn(r.stats,stat))continue;const c=statCounts[stat]??={observed:0,zero:0,positive:0,negative:0,teamPaired:0};c.observed++;c[r.stats[stat]===0?'zero':r.stats[stat]>0?'positive':'negative']++;if(volume)c.teamPaired++;}
 }
 assert.ok(teamPaired>0&&teamPaired<=defenseRows&&schoolMatched>=512);
 assert.equal(Object.keys(statCounts).length,stats.length);
 const w=createWorkspace(cache),checked=new Set(),counts={combined:0,individual:0,cutoff:0,schoolViews:0,staleViews:0,sparseViews:0,otherStatViews:0,ambiguousIdentityWithheld:0};
 // Exercise all relevant player/stat histories without repeatedly rebuilding engines.
 for(const [playerKey,a] of byPlayer){
  a.sort(order);const last=a.at(-1);
  if(new Set(a.filter(r=>r.date===last.date).map(r=>r.team)).size!==1){
   const q=w.run({playerKey,stat:Object.keys(last.stats)[0],line:1.5,asOf:new Date(Date.parse(last.date)+86400000).toISOString().slice(0,10)});assert.equal(q.reason,'LATEST_TEAM_AMBIGUOUS');counts.ambiguousIdentityWithheld++;continue;
  }
  let i=a.length-1;while(i>0&&a[i-1].team===last.team)i--;const current=a.slice(i);
  const selected=new Set(current.flatMap(r=>Object.keys(r.stats)).filter(k=>stats.includes(k)));
  if(!selected.size)continue;
  const asOf=new Date(Date.parse(last.date)+86400000).toISOString().slice(0,10);
  for(const stat of selected){
   const q=w.run({playerKey,stat,line:1.5,asOf,opponent:last.opponent});assert.ok(q.report,q.reason);const d=q.report.deepDive.defensiveUsage;
   assert.ok(d);assert.deepEqual(d,q.report.scenarios.defensiveUsage);assert.deepEqual(d,q.report.traitMatch.defensiveUsage);
   assert.equal(d.individualSnaps,null);assert.equal(d.snapShare,null);assert.equal(d.automaticAdjustment,null);assert.equal(q.projection_enabled,false);assert.equal(q.report.evidenceDependence.combinedScore,null);
   assert.ok(d.history.every(x=>x.date<asOf));assert.ok(d.historicalDefensiveActions.lastObserved.history.every(x=>x.date<asOf));
   assert.equal(d.schoolReportedSnaps.status,'SCHOOL_ARCHIVE_NOT_AVAILABLE_AT_CUTOFF');
   assert.equal(d.historicalDefensiveActions.lastObserved.games,d.historicalDefensiveActions.lastObserved.observedStatGames+d.historicalDefensiveActions.lastObserved.missingStatGames);
   if(!d.opponentWorkload.games)counts.sparseViews++;
   counts.combined++;
   if(!checked.has(stat)){
    for(const method of Object.keys(METHOD_LABELS)){const z=w.run({playerKey,stat,line:1.5,asOf,opponent:last.opponent,method});assert.deepEqual(z.detail,q.report[method]);counts.individual++;}
    const before=current.filter(r=>r.date<asOf);assert.deepEqual(d,defensiveUsage(before,stat,asOf,role,sourceEvidence,school));counts.cutoff++;checked.add(stat);
   }
  }
  if(last.team==='228'&&school.byPlayer.has(playerKey)){
   const stat=[...selected][0],q=w.run({playerKey,stat,line:1.5,asOf:availableFrom,opponent:last.opponent});assert.ok(q.report,q.reason);const d=q.report.deepDive.defensiveUsage;
   assert.equal(d.historicalDefensiveActions.stale,true);assert.equal(d.priorRoleContinuity,null);assert.equal(d.individualSnaps,null);
   assert.deepEqual(d,q.report.scenarios.defensiveUsage);assert.deepEqual(d,q.report.traitMatch.defensiveUsage);
   if(d.schoolReportedSnaps.games){assert.ok(d.schoolReportedSnaps.history.every(x=>x.date<availableFrom&&!x.eligibleForCalibration));counts.schoolViews++;}counts.staleViews++;
  }
 }
 assert.equal(checked.size,stats.length);assert.ok(counts.schoolViews>0&&counts.combined>0&&counts.staleViews>0);
 // Cover every other stat scope, including signed values and special teams.
 const other=new Set();
 for(const [playerKey,a] of byPlayer){
  const last=a.at(-1),asOf=new Date(Date.parse(last.date)+86400000).toISOString().slice(0,10);
  for(const stat of Object.keys(last.stats)){
   if(stats.includes(stat)||other.has(stat))continue;
   const input={playerKey,stat,line:1.5,asOf,opponent:last.opponent},q=w.run(input);if(!q.report)continue;
   for(const method of Object.keys(METHOD_LABELS)){
    assert.equal(q.report[method].defensiveUsage,undefined);
    assert.deepEqual(w.run({...input,method}).detail,q.report[method]);counts.individual++;
   }
   assert.equal(q.projection_enabled,false);counts.otherStatViews++;other.add(stat);
  }
 }
 assert.equal(other.size,STATS.length-stats.length);
 return {contract:'ncaaf-final-research-audit-v1',phases:{multiSourceUsage:'PASS',historicalCoverage:'PASS_WITH_DISCLOSED_GAPS',threeMethodIntegration:'PASS'},games:games.length,players:byPlayer.size,playerGameRows:rows.length,defenseRows,roleRows,teamWorkloadPairedRows:teamPaired,teamWorkloadMissingRows:defenseRows-teamPaired,schoolCoverage:school.coverage,schoolPublishedComparison:school.publishedComparisonCoverage,schoolMatchedNormalizedRows:schoolMatched,yearCounts,statCounts,...counts,exactIndependentSnapCoverage:'UNAVAILABLE',canonicalSnapRows:0,projection_enabled:false,calibrationVerified:false,requests:0,paidRequests:0};
}
if(require.main===module)try{
 const q=audit(require('./ncaaf-usage-archive.cjs').loadResearchArchive());
 console.log('NCAAF_FINAL_RESEARCH_AUDIT',JSON.stringify(q));
}catch(e){console.error(e.stack);process.exitCode=1;}
module.exports={audit};
