'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWorkspace}=require('../scripts/multisport-research-workspace.cjs');
const {SPORTS,METHODS}=require('../scripts/research-evidence-gateway.cjs');
const asOf='2025-11-11',date=i=>'2025-11-'+String(i+1).padStart(2,'0');
const nflPlayer={source:'imported',sport:'NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))};
const nbaPlayer={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Fixture Player',team:'ATL',stat:'Points',records:Array.from({length:10},(_,i)=>({gameId:String(i+1),date:date(i),team:'ATL',opp:'BOS',minutes:30,value:20}))};
const bRows=Array.from({length:10},(_,i)=>({sport:'MLB',playerKey:'mlb:1',playerId:1,name:'Fixture',role:'BATTER',gameId:String(i+1),date:date(i),team:'147',opp:'111',stats:{plateAppearances:4,atBats:4,hits:1,totalBases:1,homeRuns:0,runs:0,rbi:0,walks:0,strikeouts:1,stolenBases:0}}));
const hRows=Array.from({length:10},(_,i)=>({sport:'NHL',playerKey:'nhl:1',playerId:1,name:'Fixture',role:'SKATER',position:'C',gameId:String(100+i),date:date(i),team:'10',opp:'8',venueSide:i%2?'away':'home',seconds:1200,stats:{goals:0,assists:1,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}}));
const cRows=[],fRows=[],games=[];
for(let i=0;i<10;i++){const gameId=String(100+i),d=date(i);games.push({id:gameId,date:d,start:d+'T23:00:00Z',home:'1',away:'2'});for(let p=1;p<=12;p++){const team=p<=6?'1':'2',opponent=team==='1'?'2':'1',base={provider:'ESPN',playerId:String(p),name:'Fixture '+p,gameId,date:d,team,opponent,venueSide:team==='1'?'home':'away',completed:true};cRows.push({...base,sport:'NCAAB',playerKey:'ncaab:espn:'+p,minutes:25,points:12,rebounds:3,assists:2,threes:2,steals:1,blocks:1,turnovers:2});fRows.push({...base,sport:'NCAAF',playerKey:'ncaaf:espn:'+p,start:d+'T23:00:00Z',stats:{Carries:10,'Rushing Yards':p===1?-10:50}});}}
const nflThrough={season:2025,week:10};
const data={
 NFL:{profiles:[{...nflPlayer,name:'Fixture NFL'},{...nflPlayer,name:'Fixture NFL',stat:'Carries',records:nflPlayer.records.map(r=>({...r,value:12}))}]},
 NBA:{rows:nbaPlayer.records.map(r=>({playerId:'123',name:'Fixture NBA',gameId:r.gameId,date:r.date,team:r.team,opponent:r.opp,completed:true,minutes:r.minutes,points:r.value,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}))},
 MLB:{rows:bRows},NHL:{rows:hRows},NCAAB:{rows:cRows},NCAAF:{rows:fRows,games}
};
const w=createWorkspace(data);
const common={asOf,nflThrough};
const selections={
 NFL:{playerKey:'id:00-0000001',stat:'Rushing Yards',line:50,opponent:'DET'},
 NBA:{playerKey:'nba:123',stat:'Points',line:19.5,opponent:'BOS'},
 MLB:{playerKey:'mlb:1',role:'BATTER',stat:'hits',line:1.5,opponent:'111'},
 NHL:{playerKey:'nhl:1',role:'SKATER',stat:'shots',line:3.5,opponent:'8'},
 NCAAB:{playerKey:'ncaab:espn:1',stat:'Points',line:12,opponent:'2'},
 NCAAF:{playerKey:'ncaaf:espn:1',stat:'Rushing Yards',line:-5,opponent:'2'}
};
test('one search traverses six loaded sources, separates player identities, exposes stat and role choices',()=>{
 const q=w.search({query:'Fixture',...common,limit:100});assert.equal(q.status,'HISTORICAL_PLAYER_SEARCH');assert.equal(q.coverage.length,6);assert.ok(q.coverage.every(c=>c.status==='SEARCHED_BOUNDED_HISTORY'));assert.equal(q.totalMatches,28);assert.equal(q.players.length,28);
 assert.ok(q.players.every(p=>p.verifiedCurrentRoster===false));assert.equal(new Set(q.players.map(p=>p.sport+'|'+p.playerKey)).size,28);
 for(const sport of SPORTS){const {playerKey,stat,role=null}=selections[sport],p=q.players.find(p=>p.playerKey===playerKey);assert.ok(p,sport);assert.ok(p.statOptions.some(o=>o.stat===stat&&o.role===role),sport);}
 const ids=w.search({query:'1',...common,limit:100});assert.ok(ids.players.some(p=>p.playerKey==='mlb:1'));assert.ok(ids.players.some(p=>p.playerKey==='nhl:1'));
 assert.equal(w.search({query:'nba:123',...common}).players.length,1);
 assert.equal(w.search({query:'Fixture',...common,limit:3}).players.length,3);
});
for(const sport of SPORTS)test(sport+' search to actual combined engine and individual method parity',()=>{
 const selection={sport,...common,...selections[sport]},source=w.search({query:selection.playerKey,sport,...common});assert.ok(source.players.some(p=>p.playerKey===selection.playerKey));
 const before=JSON.stringify(data),all=w.run(selection);assert.notEqual(all.status,'UNAVAILABLE',all.reason);assert.ok(all.report.historicalReferences.length);assert.equal(all.projection_enabled,false);assert.equal(all.overProbability,null);assert.equal(all.marketLineVerified,false);assert.equal(all.report.playerKey,selection.playerKey);
 for(const method of Object.keys(METHODS)){const one=w.run({...selection,method});assert.ok(one.detail,one.reason);assert.deepEqual(one.detail,all.details[method]);assert.deepEqual(one.methodEvidence,all.report.methods[method]);assert.equal(one.details,undefined);}
 assert.equal(JSON.stringify(data),before);
});
test('chronological cutoff applied to all six sources, excludes same-day and later games',()=>{
 for(const sport of SPORTS){const s={sport,...selections[sport],asOf:'2025-11-06',nflThrough:{season:2025,week:5}},all=w.run(s);assert.notEqual(all.status,'UNAVAILABLE',all.reason);const d=all.details.deepDive;const games=sport==='NFL'?d.games:sport==='NCAAF'?d.currentTeam.games:sport==='NCAAB'?d.currentTeam.games:d.all.games;assert.equal(games,5,sport);}
 assert.equal(w.search({query:'Fixture',asOf:'2025-11-01',nflThrough:{season:2024,week:18}}).totalMatches,0);
});
test('missing source and cutoff do not silently fall back, unavailable opponent or unsupported options rejected',()=>{
 const q=createWorkspace({NBA:data.NBA}).search({query:'Fixture',...common});assert.equal(q.totalMatches,1);assert.equal(q.coverage.filter(x=>x.status==='UNAVAILABLE').length,5);
 assert.equal(w.run({sport:'NFL',...selections.NFL,asOf}).reason,'NFL_COMPLETED_WEEK_REQUIRED');
 assert.equal(w.run({sport:'MLB',...common,...selections.MLB,role:null}).reason,'STAT_OR_ROLE_UNAVAILABLE');
 assert.equal(w.run({sport:'NFL',...common,...selections.NFL,opponent:'XYZ'}).reason,'ENGINE_SELECTION_MISMATCH');
 assert.equal(w.run({sport:'NBA',...common,...selections.NBA,customExposure:5}).reason,'UNSUPPORTED_RESEARCH_OPTION');
 assert.equal(w.run({sport:'NBA',...common,...selections.NBA,playerKey:'mlb:1'}).reason,'PLAYER_HISTORY_UNAVAILABLE');
 assert.equal(w.run({sport:'NCAAF',...common,...selections.NCAAF,method:'predict'}).reason,'INVALID_SELECTION');
});
test('duplicate and mismatched source identities fail closed; signed college value is preserved',()=>{
 const bad=createWorkspace({MLB:{rows:[...bRows,bRows[0]]},NFL:{profiles:[data.NFL.profiles[0],data.NFL.profiles[0]]}});
 assert.equal(bad.run({sport:'MLB',...common,...selections.MLB}).reason,'HISTORY_INVALID');assert.equal(bad.run({sport:'NFL',...common,...selections.NFL}).reason,'HISTORY_INVALID');
 const q=w.run({sport:'NCAAF',...common,...selections.NCAAF});assert.ok(q.report.historicalReferences.some(r=>r.value===-10&&r.relation==='BELOW'));
});
test('NFL import may contain missing opponent and noncanonical names; no identity fallback',()=>{
 const canonical={...data.NFL.profiles[0],records:data.NFL.profiles[0].records.map(r=>({...r,opp:''}))};
 const x=createWorkspace({NFL:{profiles:[canonical,{...canonical,playerKey:'name:fixture|CHI'}]}});
 const q=x.search({sport:'NFL',query:'Fixture',...common});assert.equal(q.totalMatches,1);assert.equal(q.coverage[0].issues.noncanonicalOrDemoProfiles,1);assert.equal(q.coverage[0].issues.missingOpponentRows,10);
 const r=x.run({sport:'NFL',...common,...selections.NFL,opponent:null});assert.notEqual(r.status,'UNAVAILABLE',r.reason);assert.equal(r.report.contextAligned,false);
});

const {createBrain}=require('../scripts/prop-lock-brain.cjs');
const brain=createBrain(data);
for(const sport of SPORTS)test(sport+' Brain preserves native research, method evidence and historical boundaries',()=>{
 const selection={sport,...common,...selections[sport]};
 const before=JSON.stringify(data),result=brain.research(selection),expected=w.run(selection);
 assert.equal(result.contract,'prop-lock-brain-v1');
 assert.notEqual(result.status,'UNAVAILABLE',result.reason);
 assert.deepEqual(result.report,expected.report);
 assert.deepEqual(result.details,expected.details);
 assert.equal(result.sourceStatus,expected.status);
 assert.deepEqual(result.review.historical.above,expected.report.historicalReferences.filter(r=>r.relation==='ABOVE'));
 assert.deepEqual(result.review.historical.below,expected.report.historicalReferences.filter(r=>r.relation==='BELOW'));
 assert.deepEqual(result.review.historical.equal,expected.report.historicalReferences.filter(r=>r.relation==='EQUAL'));
 for(const key of Object.keys(METHODS))assert.equal(result.review.methods[key].sourceStatus,expected.report.methods[key].sourceStatus);
 assert.equal(result.review.evidenceDependence.independentMethods,false);
 for(const key of ['overProbability','underProbability','predictiveRange','adjustedRange','combinedScore'])assert.equal(result[key],null);
 assert.equal(result.projection_enabled,false);assert.equal(result.marketLineVerified,false);assert.equal(result.calibrationVerified,false);
 assert.deepEqual(brain.search({query:selection.playerKey,sport,...common}),w.search({query:selection.playerKey,sport,...common}));
 assert.deepEqual(brain.research(selection),result);
 assert.equal(JSON.stringify(data),before);
});
test('Brain fails closed on missing data, invalid selection and manual method input',()=>{
 assert.equal(createBrain({}).research({sport:'NBA',...common,...selections.NBA}).reason,'SOURCE_NOT_LOADED');
 assert.equal(brain.research({sport:'NBA',...common,...selections.NBA,playerKey:'mlb:1'}).reason,'PLAYER_HISTORY_UNAVAILABLE');
 assert.equal(brain.research({sport:'NBA',...common,...selections.NBA,method:'deepDive'}).reason,'COMBINED_SELECTION_REQUIRED');
 assert.equal(brain.research(null).status,'UNAVAILABLE');
 assert.equal(brain.research({sport:'NFL',...selections.NFL}).reason,'NFL_COMPLETED_WEEK_REQUIRED');
});

test('Brain scans all six sports from one caller-supplied slate, preserves original order and deduplicates exact selections',()=>{
 const candidates=SPORTS.map(sport=>({id:sport,sport,...selections[sport]}));
 candidates.push({...candidates[1],id:'NBA-copy'},{...candidates[1],id:'NBA-alt',line:20.5},{...candidates[1],id:'NBA-name',playerKey:undefined,playerName:'Fixture NBA'});
 // Omit undefined key rather than accidentally supply a second identifier.
 delete candidates.at(-1).playerKey;
 const before=JSON.stringify(candidates),scan=brain.scan({...common,candidates});
 assert.equal(scan.status,'SCAN_PROCESSED');assert.equal(scan.counts.submitted,9);assert.equal(scan.counts.uniqueResearchExecutions,7);
 assert.deepEqual(scan.rows.map(r=>r.id),candidates.map(c=>c.id));
 assert.equal(scan.rows[1].researchIndex,scan.rows[6].researchIndex);assert.equal(scan.rows[1].researchIndex,scan.rows[8].researchIndex);
 assert.notEqual(scan.rows[1].researchIndex,scan.rows[7].researchIndex);
 for(const [i,sport] of SPORTS.entries())assert.deepEqual(scan.researches[scan.rows[i].researchIndex].result,brain.research({sport,...common,...selections[sport]}));
 assert.equal(scan.rows[8].resolution,'UNIQUE_HISTORICAL_NAME');
 assert.ok(scan.rows.every(r=>!r.marketLineVerified&&!r.currentRosterVerified));
 assert.equal(scan.projection_enabled,false);assert.equal(scan.combinedScore,null);assert.equal(JSON.stringify(candidates),before);
});
test('Brain scan isolates unavailable rows, refuses fuzzy identity and preserves cutoff',()=>{
 const nba={sport:'NBA',...selections.NBA};
 const scan=brain.scan({...common,candidates:[{id:'valid',...nba},{id:'wrong',...nba,playerKey:'mlb:1'},{id:'name',sport:'NBA',stat:'Points',line:10,playerName:'Fixture'},{id:'override',...nba,asOf:'2026-01-01'},{id:'bad-line',...nba,line:NaN}]});
 assert.equal(scan.status,'PARTIAL_SCAN');assert.equal(scan.counts.unavailable,4);assert.deepEqual(scan.rows.map(r=>r.reason),[null,'PLAYER_HISTORY_UNAVAILABLE','EXACT_HISTORICAL_NAME_NOT_FOUND','INVALID_CANDIDATE','INVALID_CANDIDATE']);
 assert.equal(brain.scan({asOf:'2025-11-01',candidates:[{id:'empty',...nba}]}).status,'NO_RESEARCH_AVAILABLE');
 assert.equal(brain.scan({...common,candidates:[{id:'x',...nba},{id:'x',...nba}]}).reason,'INVALID_OR_DUPLICATE_CANDIDATE_ID');
 assert.equal(brain.scan({...common,candidates:Array.from({length:51},(_,i)=>({id:String(i),...nba}))}).reason,'INVALID_BATCH_SIZE');
});
test('Brain scan never guesses between shared exact historical names',()=>{
 const twins=data.NBA.rows.flatMap(r=>[r,{...r,playerId:'456'}]);
 const b=createBrain({NBA:{rows:twins}});
 const s=b.scan({...common,candidates:[{id:'twins',sport:'NBA',playerName:'Fixture NBA',stat:'Points',line:18.5}]});
 assert.equal(s.rows[0].reason,'AMBIGUOUS_HISTORICAL_NAME');
 assert.deepEqual(s.rows[0].matchingPlayerKeys.sort(),['nba:123','nba:456']);
 assert.equal(s.counts.uniqueResearchExecutions,0);
});

test('Brain quality captures sport-specific sample sizes without equating peer appearances and distinct games',()=>{
 for(const sport of SPORTS){
  const r=brain.research({sport,...common,...selections[sport]}),q=r.quality;
  assert.equal(q.contract,'prop-lock-evidence-quality-v1',sport);assert.equal(q.history.all.games,10,sport);
  assert.equal(q.matchup.historicalHeadToHead.games,10,sport);
  assert.equal(q.matchup.upcomingMatchupVerified,false);assert.equal(q.usage.verifiedUpcomingRole,false);
  assert.equal(q.qualityScore,null);assert.equal(q.calibratedConfidence,null);assert.equal(q.independentMethods,false);
  assert.ok(q.issues.includes('LIVE_CONTEXT_NOT_VERIFIED'));assert.deepEqual(q.sourceGaps,r.report.missing);
 }
 const q=sport=>brain.research({sport,...common,...selections[sport]}).quality;
 assert.deepEqual([q('NCAAB').peers.appearances,q('NCAAB').peers.distinctGames,q('NCAAB').peers.distinctPlayers],[25,5,5]);
 assert.equal(q('NFL').usage.pairedGames,10);assert.equal(q('NFL').freshness.latestDate,null);
 assert.equal(q('NBA').freshness.daysBeforeCutoff,1);assert.equal(q('MLB').usage.pairedGames,null);
 assert.equal(q('NHL').usage.currentRoleGames,10);assert.equal(q('NCAAF').usage.pairedGames,10);
 assert.equal(q('NCAAB').usage.shootingEvidenceGames,0);
 assert.equal(brain.research({sport:'NBA',...common,...selections.NBA,playerKey:'nba:999'}).quality,null);
});
test('quality uses historical cutoff, flags sparse samples and long observation gaps without predicting',()=>{
 const sparse=brain.research({sport:'NBA',...common,...selections.NBA,asOf:'2025-11-03'});
 assert.equal(sparse.quality.history.all.games,2);assert.ok(sparse.quality.issues.includes('SMALL_HISTORY_SAMPLE'));
 const old=brain.research({sport:'NBA',...common,...selections.NBA,asOf:'2026-01-01'});
 assert.equal(old.quality.freshness.daysBeforeCutoff,52);
 assert.ok(old.quality.issues.includes('LONG_OBSERVATION_GAP_REVIEW'));
 assert.equal(old.quality.qualityScore,null);assert.equal(old.projection_enabled,false);
});

const snapshotAt='2025-11-12T15:00:00Z',observedAt='2025-11-12T14:55:00Z',startsAt='2025-11-12T23:00:00Z';
const teams={NFL:'CHI',NBA:'ATL',MLB:'147',NHL:'10',NCAAB:'1',NCAAF:'1'};
function liveEntry(sport,id=sport){
 const m=selections[sport];
 return {id,event:{sport,eventId:'fixture-'+sport,teams:[teams[sport],m.opponent],startsAt,observedAt,source:'fixture-schedule'},
 market:{sport,eventId:'fixture-'+sport,team:teams[sport],...m,observedAt,source:'fixture-market'}};
}
test('pregame slate validates six supplied markets and researches five date-based sports, holds NFL calendar alignment',()=>{
 const entries=SPORTS.map(sport=>liveEntry(sport));
 const before=JSON.stringify(entries),result=brain.researchSlate({snapshotAt,nflThrough,entries});
 assert.equal(result.status,'SLATE_PREPARED_UNVERIFIED');assert.equal(result.counts.accepted,6);assert.equal(result.counts.researchEligible,5);
 assert.equal(result.asOf,'2025-11-11');assert.equal(result.rows[0].researchReason,'NFL_EVENT_WEEK_ALIGNMENT_REQUIRED');
 assert.equal(result.rows[0].researchIndex,null);assert.equal(result.researches.length,5);
 for(const row of result.rows.slice(1)){assert.notEqual(row.researchStatus,'UNAVAILABLE');const r=result.researches[row.researchIndex].result;assert.deepEqual(r,brain.research({sport:row.market.sport,...common,...selections[row.market.sport]}));}
 assert.equal(result.marketLineVerified,false);assert.equal(result.liveFeedConnected,false);assert.equal(result.projection_enabled,false);assert.equal(JSON.stringify(entries),before);
});
test('pregame slate rejects stale, future, post-start and mismatched market metadata without suppressing valid rows',()=>{
 const entries=['valid','stale','future','started','mismatch','bad-date'].map(id=>liveEntry('NBA',id));
 entries[1].market.observedAt='2025-11-12T14:40:00Z';entries[2].market.observedAt='2025-11-12T15:01:00Z';
 entries[3].event.startsAt=snapshotAt;entries[4].market.opponent='NYK';entries[5].market.observedAt='2025-11-31T14:55:00Z';
 const r=brain.researchSlate({snapshotAt,entries});
 assert.deepEqual(r.rows.map(x=>x.reason??null),[null,'STALE_OBSERVATION','FUTURE_OBSERVATION','EVENT_NOT_PREGAME','MARKET_EVENT_MISMATCH','INVALID_TIMESTAMP']);
 assert.equal(r.counts.accepted,1);assert.equal(r.researches.length,1);
 assert.equal(brain.researchSlate({snapshotAt,entries:[entries[0],entries[0]]}).reason,'INVALID_OR_DUPLICATE_ENTRY_ID');
 assert.equal(brain.researchSlate({snapshotAt:'2025-11-12',entries:[entries[0]]}).reason,'INVALID_SNAPSHOT_TIMESTAMP');
});
test('context is never verified or applied to research, rejects mismatches and duplicate types',()=>{
 const entry=liveEntry('NBA'),context={type:'availability',sport:'NBA',eventId:entry.event.eventId,playerKey:entry.market.playerKey,observedAt,source:'fixture-injury',value:{status:'out'}};
 const r=brain.researchSlate({snapshotAt,entries:[{...entry,context:[context,{...context,type:'lineup',value:{status:'starter'},playerKey:'nba:999'},{type:'weather',sport:'NBA',eventId:entry.event.eventId,observedAt,source:'fixture-weather',value:{venue:'indoor',temperatureF:70}}]}]});
 assert.equal(r.rows[0].reportedOutUnverified,true);assert.deepEqual(r.rows[0].contextGaps,['lineup']);
 assert.equal(r.rows[0].context[0].automaticAdjustment,null);assert.equal(r.rows[0].context[1].reason,'CONTEXT_IDENTITY_MISMATCH');
 assert.deepEqual(r.researches[0].result,brain.research({sport:'NBA',...common,...selections.NBA}));
 const dup=brain.researchSlate({snapshotAt,entries:[{...entry,context:[context,{...context,value:{status:'active'}}]}]});
 assert.equal(dup.rows[0].reportedOutUnverified,false);
 assert.ok(dup.rows[0].context.every(c=>c.reason==='DUPLICATE_CONTEXT_TYPE'));
});


test('NFL slate can run the existing three-step research only after supplied calendar alignment',()=>{
 const entry=liveEntry('NFL');entry.event.eventId='987';entry.market.eventId='987';
 const codes='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
 const game=(id,kickoff,week,a,b,state)=>({id:String(id),kickoff,season:2025,seasonType:2,week,state,completed:state==='post',teams:[{abbreviation:a,homeAway:'home'},{abbreviation:b,homeAway:'away'}]});
 const snap=(events,fetchedAt)=>({schemaVersion:1,sport:'NFL',type:'schedule',source:'ESPN',verification:'unverified',scope:'provider_default_scoreboard',fetchedAt,count:events.length,events});
 const nflSchedule=snap([game(987,startsAt,11,'CHI','DET','pre')],observedAt);
 const nflCompletedSchedule=snap(Array.from({length:16},(_,i)=>game(i+1,'2025-11-09T18:00:00Z',10,codes[2*i],codes[2*i+1],'post')),'2025-11-11T12:00:00Z');
 const input={snapshotAt,nflThrough,entries:[entry,liveEntry('NBA')],nflSchedule,nflCompletedSchedule};
 const r=brain.researchSlate(input);
 assert.equal(r.counts.researchEligible,2);assert.equal(r.rows[0].nflAlignment.status,'ALIGNED_SUPPLIED_UNVERIFIED');
 assert.equal(r.nflCutoffVerified,false);assert.equal(r.marketLineVerified,false);assert.equal(r.projection_enabled,false);
 assert.deepEqual(r.researches[r.rows[0].researchIndex].result,brain.research({sport:'NFL',...common,...selections.NFL}));
 assert.deepEqual(r.researches[r.rows[1].researchIndex].result,brain.research({sport:'NBA',...common,...selections.NBA}));
 const unsafe=brain.researchSlate({...input,nflThrough:{season:2025,week:11}});
 assert.equal(unsafe.rows[0].researchReason,'NFL_CUTOFF_NOT_BEFORE_EVENT_WEEK');assert.equal(unsafe.rows[0].researchIndex,null);assert.notEqual(unsafe.rows[1].researchStatus,'UNAVAILABLE');
});
