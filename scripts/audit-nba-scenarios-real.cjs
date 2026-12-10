'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {nbaHistoryFoundation}=require('./nba-history-foundation');
const {nbaProviderFetch}=require('./nba-provider');
const {nbaBoxscoreReader}=require('./nba-boxscore-retrieval');
const {nbaGameContext}=require('./nba-game-context');
const {nbaScenariosCombined}=require('./nba-scenarios-combined');
const {fetchInjuries}=require('./nba-espn-injury-probe.cjs');
const {listing}=require('./nba-espn-injury-browser');
const {extend}=require('./nba-current-history');
const {analyze}=require('./nba-current-rotation');
const {nbaThreeStep}=require('./nba-three-step');
async function main(){
 const rows=JSON.parse(fs.readFileSync('nba-audit/normalized.json','utf8'));
 const normalized=nbaHistoryFoundation(rows);
 assert.equal(normalized.status,'NORMALIZED_HISTORY');
 assert.equal(normalized.issues.invalid,0);assert.equal(normalized.issues.duplicate,0);
 const profiles=normalized.profiles;
 const team='ATL';
 const roster=await nbaProviderFetch(team,'roster'),schedule=await nbaProviderFetch(team,'schedule');
 const candidates=profiles.filter(p=>p.stat==='Points'&&p.team===team&&p.records.length>=50).sort((a,b)=>b.records.length-a.records.length||a.playerKey.localeCompare(b.playerKey));
 const matched=candidates.filter(p=>nbaGameContext(p,roster,schedule).status==='MATCHED_SOURCE_CONTEXT');
 console.log('IDENTITY_COVERAGE',JSON.stringify({team,candidates:candidates.length,matched:matched.length}));
 assert.ok(matched.length,'No eligible historical player matches current roster and upcoming game');
 const context=nbaGameContext(matched[0],roster,schedule);
 const opponent=context.game.opponent;
 const opponentSchedule=await nbaProviderFetch(opponent,'schedule'),opponentRoster=await nbaProviderFetch(opponent,'roster');
 const reader=nbaBoxscoreReader();
 const a=await reader.collect(schedule),b=await reader.collect(opponentSchedule);
 const expanded=await reader.collect(schedule,{backfill:true});
 const injury=await fetchInjuries(),now=Date.now();
 const general={team:listing(injury.raw,roster,team,{now,fetchedAt:injury.fetchedAt}),opponent:listing(injury.raw,opponentRoster,opponent,{now,fetchedAt:injury.fetchedAt})};
 const participation=a.participation;
 const currentIds=new Set((participation?.games||[]).map(g=>g.gameId));
 const reports=[];
 for(const p of matched.slice(0,3)){
  for(const stat of ['Points','Rebounds','Assists']){
   const profile=profiles.find(q=>q.playerKey===p.playerKey&&q.stat===stat);
   assert.ok(profile);
   // Historical median line is reproducible test input, not a sportsbook quote.
   const values=profile.records.map(r=>r.value).sort((a,b)=>a-b);
   const line=values[Math.floor(values.length/2)]+0.5;
   const opts={now,roster,schedule,opponentRoster,opponentSchedule,teamPace:a.pace,opponentPace:b.pace,participation};
   const result=nbaScenariosCombined(profile,line,opts);
   assert.equal(result.status,'DESCRIPTIVE_COMBINED_EVIDENCE');
   assert.equal(result.projection_enabled,false);assert.equal(result.overProbability,null);assert.equal(result.adjustedRange,null);
   console.log('REST_SOURCE_DIAGNOSTIC',JSON.stringify({now:new Date(now).toISOString(),context:result.context.game,teamRest:result.conditions.teamRest,opponentRest:result.conditions.opponentRest,schedules:[schedule,opponentSchedule].map(s=>({team:s.team,fetchedAt:s.fetchedAt,target:s.games.find(g=>g.id===result.context.game.id)||null,nearby:s.games.filter(g=>Math.abs(Date.parse(g.start)-now)<14*86400000).map(g=>({id:g.id,start:g.start,status:g.status,home:g.home,away:g.away}))}))}));
   for(const [side,snapshot] of [['team',schedule],['opponent',opponentSchedule]]){
    const rest=result.conditions[side+'Rest'],pace=result.conditions[side+'Pace'];
    if(rest.status==='SCHEDULE_OBSERVED'){assert.equal(pace.status,'HISTORICAL_ESTIMATE');continue;}
    // An independently observed future intervening game makes confirmed rest unavailable.
    const target=snapshot.games.find(g=>g.id===result.context.game.id);
    assert.ok(target&&target.start===result.context.game.start&&target.status==='SCHEDULED');
    const preceding=snapshot.games.filter(g=>Date.parse(g.start)<Date.parse(target.start));
    const lastFinal=preceding.filter(g=>g.status==='FINAL').sort((a,b)=>Date.parse(b.start)-Date.parse(a.start))[0];
    assert.ok(lastFinal&&Date.parse(lastFinal.start)<now);
    const blockers=preceding.filter(g=>g.id!==lastFinal.id&&Date.parse(g.start)>=Date.parse(lastFinal.start)&&!['POSTPONED','CANCELLED'].includes(g.status));
    assert.ok(blockers.length&&blockers.every(g=>g.status==='SCHEDULED'&&Date.parse(g.start)>now),'Unexpected unresolved historical schedule');
    assert.equal(rest.status,'UNAVAILABLE');assert.equal(rest.reason,'INTERVENING_GAME_UNRESOLVED');
    assert.equal(pace.status,'UNAVAILABLE');assert.equal(pace.reason,'SCHEDULE_UNVERIFIED');
    assert.equal(result.conditions.restAdvantageDays,null);
    assert.ok(result.missing.includes(side+'Rest'));assert.ok(result.missing.includes(side+'Pace'));
    console.log('EXPECTED_FUTURE_REST_WITHHOLD',JSON.stringify({side,blockers:blockers.map(g=>({id:g.id,start:g.start}))}));
   }
   const noSource=nbaScenariosCombined(profile,line,{now});
   assert.equal(noSource.status,'HISTORICAL_ONLY');assert.ok(noSource.missing.includes('GAME_CONTEXT'));
   const stale=nbaScenariosCombined(profile,line,{...opts,now:now+7200000});
   assert.equal(stale.status,'HISTORICAL_ONLY');
   assert.ok(result.missing.includes('PLAYER_TEAM_INJURIES'));
   const extension=extend(profile,a.history,nbaGameContext(profile,roster,schedule,{now}),{now});
   const overlap=extension.profile.records.filter(r=>currentIds.has(r.gameId));
   const currentRotation=analyze(profile,line,{context:nbaGameContext(profile,roster,schedule,{now}),schedule,roster,history:expanded.history,participation:expanded.participation,now});
   assert.equal(currentRotation.status,'OBSERVED_CURRENT_ROTATION');
   assert.equal(currentRotation.projection_enabled,false);
   assert.equal(currentRotation.coverage.covered+currentRotation.coverage.missing.length+currentRotation.coverage.unknown.length,currentRotation.coverage.observedFinals);
   console.log('CURRENT_ROTATION_AUDIT',JSON.stringify({playerKey:p.playerKey,stat,coverage:currentRotation.coverage,comparisons:currentRotation.comparisons.map(x=>({id:x.id,status:x.evidence.status,with:x.evidence.withTeammate?.games,without:x.evidence.withoutTeammate?.games,conflict:x.conflict}))}));
   const full=nbaThreeStep(profile,line,{...opts,profiles,recentHistory:expanded.history});
   assert.equal(full.opponent,opponent);assert.equal(full.projection_enabled,false);assert.equal(full.adjustedRange,null);assert.equal(full.overProbability,null);
   assert.ok(full.references.some(r=>r.method==='Deep Dive'));
   assert.equal(full.traitMatch.projection_enabled,false);
   if(full.traitMatch.status==='DESCRIPTIVE_TRAIT_MATCH'){assert.ok(full.traitMatch.peerSample.games>=15);assert.ok(full.traitMatch.peerSample.players>=5);assert.ok(full.traitMatch.peerSample.uniqueGames>=5);}
   else assert.ok(full.missing.includes('TRAIT_SAMPLE_OR_CONTEXT'));
   console.log('THREE_STEP_REAL_AUDIT',JSON.stringify({playerKey:p.playerKey,stat,line,status:full.status,traitStatus:full.traitMatch.status,traitReason:full.traitMatch.reason,peerSample:full.traitMatch.peerSample,selection:full.traitMatch.selection,references:full.references,ranges:full.ranges,flags:full.flags,missing:full.missing,recent:full.recent}));
   const audit=result.calibration;
   reports.push({playerKey:p.playerKey,stat,line,lineType:'HISTORICAL_MEDIAN_TEST_LINE',historyGames:profile.records.length,latestHistoricalDate:profile.records.at(-1).date,boxScoreOverlap:overlap.length,extensionStatus:extension.status,extensionReason:extension.reason,addedCurrentAppearances:extension.added,coverageComplete:false,conditions:{teamPace:result.conditions.teamPace,opponentPace:result.conditions.opponentPace},calibration:{status:audit.status,reason:audit.reason,coverage:audit.observedCoverage,target:audit.targetCoverage,mae:audit.meanAbsoluteError,holdout:audit.holdoutGames},flags:result.flags,missing:result.missing});
  }
 }
 console.log('REAL_SCENARIOS_AUDIT',JSON.stringify({status:'DESCRIPTIVE_RESEARCH_AUDIT',team,opponent,requests:reader.requestCount(),teamBoxCoverage:a.results,opponentBoxCoverage:b.results,generalInjuries:Object.fromEntries(Object.entries(general).map(([k,v])=>[k,{status:v.status,reason:v.reason,matched:v.players.length,withheld:v.withheld,gameSpecificAvailabilityVerified:v.gameSpecificAvailabilityVerified}])),reports,limitations:['Historical season ends April 2026; current box scores may not overlap.','General injury listings do not establish game-specific availability.','No condition-adjusted forecast or predictive accuracy claim.']}));
 assert.ok(reader.requestCount()<=20);
 assert.ok(reports.some(r=>r.addedCurrentAppearances>0&&r.boxScoreOverlap>0),'No actual current-season history bridge established');
 assert.ok(reports.some(r=>r.calibration.status==='HISTORICAL_INTERVAL_AUDIT'),'No historical interval audited');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
