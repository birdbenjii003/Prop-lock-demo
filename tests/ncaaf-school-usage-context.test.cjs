'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sources}=require('../scripts/prop-lock-ncaaf-school-snap-chart-v1.cjs');
const {buildSchoolUsage,schoolUsage,availableFrom}=require('../scripts/ncaaf-school-usage-context.cjs');
const {defensiveUsage}=require('../scripts/ncaaf-defensive-usage-context.cjs');
const {createWorkspace}=require('../scripts/ncaaf-research-workspace.cjs');
function fixture(){
 const scope=sources.flatMap(s=>s.games.map(g=>({date:s.year+'-'+g[1],opponent:g[2],source:s.url,sourceSha256:s.sha})));
 const rows=Array.from({length:713},(_,i)=>({...scope[i%27],gameId:String(100+i%27),team:'228',playerKey:'ncaaf:espn:'+String(1+Math.floor(i/27)),name:'Player '+Math.floor(i/27),jersey:Math.floor(i/27),individualDefensiveSnaps:10,status:i<512?'SCHOOL_CHART_SNAP_IDENTITY_LINKED':'SCHOOL_CHART_STABLE_SEASON_ID_SHADOW',independentSnapChartVerified:false,eligibleForCalibration:false,publishedAfterSeason:true}));
 return {report:{contract:'ncaaf-school-snap-chart-v12',canonicalSnapRows:0,independentlyVerifiedRows:0,projection_enabled:false,calibrationVerified:false,pendingRows:0,linkedRows:512,shadowRows:201},rows,schoolOnly:[],sourceConflicts:[]};
}
test('school-only archive validates 713 identities without independent snap claims',()=>{
 const p=fixture(),e=buildSchoolUsage(p);
 assert.deepEqual(e.coverage,{rows:713,direct:512,shadow:201,games:27});
 for(const mutate of [x=>x.rows[0].source='https://example.com',x=>x.rows[0].opponent='999',x=>x.rows[0].eligibleForCalibration=true,x=>x.rows[0].individualDefensiveSnaps=0,x=>x.rows[0].sourceSha256='bad',x=>x.rows[0].status='FAKE',x=>x.rows[0].playerKey=x.rows[27].playerKey,x=>x.report.independentlyVerifiedRows=1]){
  const a=structuredClone(p);mutate(a);assert.throws(()=>buildSchoolUsage(a));
 }
});
test('school research is cutoff-safe, noncanonical and never supplies a missing stat outcome',()=>{
 const p=fixture(),e=buildSchoolUsage(p);
 const s=e.byPlayer.get('ncaaf:espn:1'),selected=s.slice(-6),current=selected.slice(0,5).map(r=>({...r,completed:true,categories:['defensive'],stats:{'Total Tackles':2}}));
 // Separate later school-reported rows are not added to the observed box history.
 const before=schoolUsage(current,'2025-12-31',e);assert.equal(before.games,0);assert.equal(before.status,'SCHOOL_ARCHIVE_NOT_AVAILABLE_AT_CUTOFF');
 const d=schoolUsage(current,availableFrom,e);assert.equal(d.games,6);assert.equal(d.history.filter(r=>r.normalizedAppearancePresent).length,5);assert.equal(d.individualSnaps,null);assert.equal(d.snapShare,null);assert.equal(d.eligibleForCalibration,false);
 const bad=structuredClone(current);bad[0].opponent='999';assert.equal(schoolUsage(bad,availableFrom,e).games,5);
 assert.equal(schoolUsage(current,availableFrom,{...e,status:'SCHOOL_ARCHIVE_INVALID'}).games,0);
 const c=defensiveUsage(current,'Total Tackles',availableFrom,null,new Map(),e);
 assert.equal(c.historicalDefensiveActions.stale,true);assert.equal(c.historicalDefensiveActions.lastObserved.average,2);assert.equal(c.observedGames,0);assert.equal(c.priorRoleContinuity,null);
 assert.equal(c.schoolReportedSnaps.games,6);assert.equal(c.individualSnaps,null);
 const rows=current.map(r=>({...r,sport:'NCAAF',provider:'ESPN',playerId:'1'})),games=rows.map(r=>({id:r.gameId,date:r.date,home:'228',away:r.opponent}));
 const w=createWorkspace({rows,games,schoolSnapEvidence:e}),q=w.run({playerKey:'ncaaf:espn:1',stat:'Total Tackles',line:2.5,asOf:availableFrom,opponent:rows.at(-1).opponent});
 assert.ok(q.report);for(const method of ['deepDive','scenarios','traitMatch'])assert.equal(q.report[method].defensiveUsage.schoolReportedSnaps.games,6);
 assert.equal(q.report.deepDive.currentTeam.games,5);assert.equal(q.projection_enabled,false);assert.equal(q.overProbability,null);
});

test('public independent-report comparison preserves distinct school and reported values, without canonical promotion',()=>{
 const tuples=require('./clemson-school-snap-audit-v13.fixture.json');
 const scope=sources.flatMap(s=>s.games.map(g=>({date:s.year+'-'+g[1],opponent:g[2],source:s.url,sourceSha256:s.sha})));
 const keys=new Map(),rows=tuples.map(([date,name,position,individualDefensiveSnaps],i)=>{
  const k=date.slice(0,4)+'|'+name;if(!keys.has(k))keys.set(k,String(keys.size+1));
  const game=scope.find(s=>s.date===date);
  return {...game,gameId:String(100+scope.indexOf(game)),team:'228',playerKey:'ncaaf:espn:'+keys.get(k),name,position,jersey:0,individualDefensiveSnaps,status:i<512?'SCHOOL_CHART_SNAP_IDENTITY_LINKED':'SCHOOL_CHART_STABLE_SEASON_ID_SHADOW',independentSnapChartVerified:false,eligibleForCalibration:false,publishedAfterSeason:true};
 });
 const cache={...fixture(),rows},e=buildSchoolUsage(cache,{includePublishedComparison:true});
 assert.deepEqual(e.publishedComparisonCoverage,{games:14,matched:237,disagreed:126,notListed:15,noQualifiedSource:335,seasonAgreements:40,seasonDisagreements:57,rawIndependentGameChartAvailable:false,productionSnapUsageReady:false,eligibleForCalibration:false});
 const playerKey='ncaaf:espn:'+keys.get('2025|Wade Woodaz'),source=e.byPlayer.get(playerKey),current=source.map(r=>({...r,completed:true,categories:['defensive'],stats:{'Total Tackles':2}}));
 const q=schoolUsage(current,availableFrom,e);
 const w=q.history.find(r=>r.date==='2025-09-20');
 assert.equal(w.schoolReportedDefensiveSnaps,65);assert.equal(w.publicGameCountComparison.reportedPffSnaps,63);assert.equal(w.publicGameCountComparison.alternativePublishedCount,64);assert.equal(w.publicGameCountComparison.publisherDisagreement,true);
 assert.equal(w.publicSeasonCountComparison.schoolSeasonSnaps,610);assert.equal(w.publicSeasonCountComparison.pffSeasonSnaps,610);assert.equal(w.publicSeasonCountComparison.gameLevelEvidence,false);
 assert.equal(q.publishedComparison.eligibleForCalibration,false);assert.equal(q.publishedComparison.rawIndependentGameChartVerified,false);assert.equal(q.individualSnaps,null);assert.equal(q.snapShare,null);
 assert.equal(q.publishedComparison.matches+q.publishedComparison.disagreements+q.publishedComparison.notListed+q.publishedComparison.noQualifiedSource,q.games);
 assert.equal(schoolUsage(current,'2026-12-26',e).publishedComparison,undefined);
 const mismatched=structuredClone(current);mismatched.find(r=>r.date==='2025-09-20').opponent='999';assert.equal(schoolUsage(mismatched,availableFrom,e).history.some(r=>r.date==='2025-09-20'),false);
 assert.equal(defensiveUsage(current,'Total Tackles',availableFrom,null,new Map(),e).schoolReportedSnaps.publishedComparison.eligibleForCalibration,false);
 const rows2=current.map(r=>({...r,sport:'NCAAF',provider:'ESPN',playerId:playerKey.split(':').at(-1)})),games=rows2.map(r=>({id:r.gameId,date:r.date,home:'228',away:r.opponent})),workspace=createWorkspace({rows:rows2,games,schoolSnapEvidence:e});
 const req={playerKey,stat:'Total Tackles',line:2.5,asOf:availableFrom,opponent:rows2.at(-1).opponent},report=workspace.run(req);
 assert.ok(report.report);assert.equal(report.projection_enabled,false);
 for(const method of ['deepDive','scenarios','traitMatch']){assert.deepEqual(report.report[method].defensiveUsage.schoolReportedSnaps,q);assert.deepEqual(workspace.run({...req,method}).detail,report.report[method]);}
});
