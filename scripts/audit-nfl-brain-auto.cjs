'use strict';
// Acceptance audit only: real retained data and schedule, synthetic thresholds.
const assert=require('node:assert/strict'),path=require('node:path');
const {loadEvidence,loadProfiles}=require('./prop-lock-nfl-auto.cjs');
const {loadAvailability,assessAvailability}=require('./prop-lock-nfl-availability.cjs');
const {researchPublishedNflMarkets,gradeCompletedNflResearch}=require('./prop-lock-brain.cjs');
const {loadWeather,assessWeather}=require('./prop-lock-nfl-weather.cjs');
const root=path.join(__dirname,'..'),dir=process.argv[2];
assert.ok(dir,'Temporary live evidence directory is required');
const snapshotAt=new Date().toISOString(),e=loadEvidence(dir,snapshotAt);
assert.ok(!e.reason,e.reason);
const loaded=loadProfiles(root,e),availability=loadAvailability(dir,snapshotAt);
assert.equal(availability.crossStatus,'CROSSWALK_CURRENT');
assert.equal(availability.injuryStatus,'INJURY_REPORT_CURRENT');
const weather=loadWeather(dir,snapshotAt,e),weatherCoverage={};
const requireWeather=process.argv.includes('--require-weather');
if(requireWeather)assert.equal(weather.status,'WEATHER_SNAPSHOT_CURRENT');
for(const event of e.mapped.filter(x=>x.state==='pre'&&Date.parse(x.kickoff)>Date.parse(snapshotAt))){
 const w=assessWeather(weather,event,e.manifest.ids.get(event.id),snapshotAt);
 weatherCoverage[w.status]=(weatherCoverage[w.status]??0)+1;
 assert.equal(w.automaticAdjustment,null);
}
if(requireWeather){
 assert.ok(weatherCoverage.KICKOFF_FORECAST_UNVERIFIED>0,JSON.stringify(weatherCoverage));
 console.log('NFL_WEATHER_REAL_PASS',JSON.stringify(weatherCoverage));
}else console.log('NFL_WEATHER_NOT_REQUERIED',JSON.stringify(weatherCoverage));
const markets=[],held=[],diagnostics={},seen=new Set();
for(const event of e.mapped.filter(x=>x.state==='pre'&&x.completed!==true&&Date.parse(x.kickoff)>Date.parse(snapshotAt))){
 const teams=event.teams.map(t=>t.abbreviation);
 const candidates=loaded.profiles.filter(p=>['Rushing Yards','Receiving Yards','Passing Yards'].includes(p.stat)&&/^id:00-\d{7}$/.test(p.playerKey)&&teams.includes(p.team)&&p.records.length>=5&&p.records.at(-1).season===e.cut.season).sort((a,b)=>b.records.length-a.records.length||a.playerKey.localeCompare(b.playerKey));
 for(const p of candidates){
  if(seen.has(p.playerKey))continue;seen.add(p.playerKey);
  const a=assessAvailability(availability,p,p.team),k=a.reason??a.scenarioGate;diagnostics[k]=(diagnostics[k]??0)+1;
  if(a.injuryStatus!=='ID_TEAM_NAME_MATCH_UNVERIFIED')continue;
  const m={id:'acceptance-'+p.playerKey,eventId:event.id,playerKey:p.playerKey,stat:p.stat,line:50.5,team:p.team,observedAt:snapshotAt,source:'TEST_ONLY_SYNTHETIC_THRESHOLD'};
  if(a.scenarioGate==='HOLD_REPORTED_UNAVAILABLE'){if(held.length<2)held.push(m);}
  else if(markets.length<4)markets.push(m);
 }
}
assert.ok(markets.length>0,JSON.stringify({reason:'No actual ID-corroborated injury context',coverage:availability.coverage,diagnostics}));
const result=researchPublishedNflMarkets({snapshotAt,markets:[...markets,...held]},{rootDir:root,liveDir:dir});
assert.equal(result.status,'NFL_RESEARCH_PREPARED_UNVERIFIED',JSON.stringify({reason:result.reason,historyReason:result.historyReason,rows:result.rows?.map(r=>({reason:r.reason,researchReason:r.researchReason}))}));
assert.equal(result.marketLineVerified,false);assert.equal(result.projection_enabled,false);assert.equal(result.currentRosterVerified,false);
let successful=0,blocked=0;
for(const row of result.rows){
 assert.ok(row.scenarioWeather);assert.equal(row.scenarioWeather.automaticAdjustment,null);
 assert.equal(row.scenarioAvailability?.injuryStatus,'ID_TEAM_NAME_MATCH_UNVERIFIED');
 assert.equal(row.scenarioAvailability?.automaticAdjustment,null);
 assert.equal(row.scenarioAvailability?.upcomingAvailabilityVerified,false);
 if(row.scenarioAvailability.scenarioGate==='HOLD_REPORTED_UNAVAILABLE'){
  assert.equal(row.reason,'NFL_REPORTED_UNAVAILABLE_REVIEW');assert.equal(row.researchIndex,null);blocked++;continue;
 }
 assert.notEqual(row.researchIndex,null,JSON.stringify({reason:row.reason,researchReason:row.researchReason}));
 const r=result.researches[row.researchIndex].result;
 assert.ok(r.report.historicalReferences.length>0,'Missing historical references');
 assert.deepEqual(Object.keys(r.report.methods),['deepDive','scenarios','traitMatch']);
 assert.equal(r.projection_enabled,false);successful++;
}
console.log('NFL_BRAIN_AUTO_REAL_PASS',JSON.stringify({season:result.nflThrough.season,completedWeek:result.nflThrough.week,eventWeek:result.eventWeek,history:result.history,successful,blockedReportedUnavailable:blocked,thresholds:'SYNTHETIC_TEST_ONLY',marketLineVerified:false,predictionsEnabled:false}));
console.log('NFL_BRAIN_AVAILABILITY_REAL_PASS',JSON.stringify({playersReviewed:seen.size,coverage:availability.coverage,diagnostics,successful,blockedReportedUnavailable:blocked,sourceVerified:false,upcomingAvailabilityVerified:false}));

const outcomeMarkets=[],expectedOutcome=new Map();
for(const p of loaded.profiles){
 if(!['Passing Yards','Rushing Yards','Receiving Yards'].includes(p.stat)||!/^id:00-\d{7}$/.test(p.playerKey))continue;
 const r=p.records.find(r=>r.season===e.cut.season&&r.week===e.cut.week&&Number.isInteger(r.value)&&r.value>0);
 if(!r)continue;
 const g=[...e.manifest.ids.values()].find(g=>g.week===e.cut.week&&[g.home,g.away].includes(p.team));
 if(!g)continue;
 for(const offset of [-.5,0,.5]){
  const id='outcome-'+outcomeMarkets.length;
  outcomeMarkets.push({id,eventId:g.id,playerKey:p.playerKey,stat:p.stat,team:p.team,line:r.value+offset,observedAt:new Date(Date.parse(g.kickoff)-600000).toISOString(),source:'TEST_ONLY_SYNTHETIC_THRESHOLD'});
  expectedOutcome.set(id,{actual:r.value,outcome:offset<0?'ABOVE':offset>0?'BELOW':'EQUAL'});
 }
 if(outcomeMarkets.length>=24)break;
}
assert.ok(outcomeMarkets.length>=12);
const outcomes=gradeCompletedNflResearch({snapshotAt,markets:outcomeMarkets},{rootDir:root,liveDir:dir});
assert.equal(outcomes.status,'OUTCOMES_COMPARED_UNVERIFIED',JSON.stringify(outcomes));
let compared=0;const outcomeCounts={};
for(const row of outcomes.rows){
 if(row.status==='WITHHELD')continue;
 assert.equal(row.actual,expectedOutcome.get(row.id).actual);
 assert.equal(row.outcome,expectedOutcome.get(row.id).outcome);
 assert.equal(row.settlementVerified,false);assert.equal(row.calibrationVerified,false);
 outcomeCounts[row.outcome]=(outcomeCounts[row.outcome]??0)+1;compared++;
}
assert.ok(compared>=12,JSON.stringify(outcomes.rows));
console.log('NFL_OUTCOME_COMPARISON_REAL_PASS',JSON.stringify({submitted:outcomeMarkets.length,compared,outcomes:outcomeCounts,thresholds:'SYNTHETIC_TEST_ONLY',settlementVerified:false,calibrationVerified:false}));
