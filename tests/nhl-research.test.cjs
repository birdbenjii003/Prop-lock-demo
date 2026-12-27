'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/nhl-research.cjs');
const row=(i,playerId=1,overrides={})=>({sport:'NHL',playerKey:'nhl:'+playerId,playerId,name:'Fixture '+playerId,role:'SKATER',position:'C',gameId:String(100+i),date:'2025-10-'+String(i+1).padStart(2,'0'),team:'10',opp:'8',venueSide:i%2?'away':'home',seconds:1200,stats:{goals:0,assists:1,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0},...overrides});
const opts={playerKey:'nhl:1',role:'SKATER',stat:'shots',line:3.5,asOf:'2025-11-01',opponent:'8'};
const history=()=>Array.from({length:10},(_,i)=>row(i));
test('historical line counts, head to head and venue splits',()=>{const x=run(history(),opts);assert.equal(x.deepDive.all.average,4);assert.equal(x.deepDive.all.above,10);assert.equal(x.deepDive.h2h.games,10);assert.equal(x.deepDive.venue.home.games,5);assert.equal(x.projection_enabled,false);});
test('ice-time scenarios are conditional and conflict with history when assumptions cross line',()=>{const x=run(history(),{...opts,customMinutes:10});assert.equal(x.scenarios.rate,.2);assert.equal(x.scenarios.references.at(-1).estimate,2);assert.ok(x.flags.includes('HISTORICAL_CONDITIONAL_DISAGREEMENT'));assert.equal(x.overProbability,null);});
test('chronological comparable skaters require position and independent sample depth',()=>{const peers=Array.from({length:5},(_,j)=>Array.from({length:10},(_,i)=>row(i,j+2))).flat();const x=run([...history(),...peers],opts);assert.equal(x.traitMatch.status,'DESCRIPTIVE_PEER_MATCH');assert.equal(x.traitMatch.sample.games,25);assert.equal(x.traitMatch.players,5);const y=run([...history(),...peers.map(r=>({...r,position:'D'}))],opts);assert.equal(y.traitMatch.status,'INSUFFICIENT_PEER_SAMPLE');});
test('future appearances excluded, duplicate and conflicting totals rejected',()=>{const a=history();assert.equal(run([...a,row(10)],{...opts,asOf:'2025-10-11'}).deepDive.all.games,10);assert.equal(run([...a,a[0]],opts).reason,'HISTORY_CONFLICT');assert.equal(run([{...a[0],stats:{...a[0].stats,points:9}}],opts).reason,'HISTORY_CONFLICT');});
test('goalie workload requires explicit starter or relief selection',()=>{const a=history().map((r,i)=>({...r,role:'GOALIE',position:'G',goalieRole:i===0?'RELIEVER':'STARTER',seconds:3600,stats:{saves:25,shotsAgainst:27,goalsAgainst:2}}));const o={...opts,role:'GOALIE',stat:'saves',line:24.5};assert.equal(run(a,o).scenarios.status,'GOALIE_ROLE_REQUIRED');const x=run(a,{...o,goalieRole:'STARTER'});assert.equal(x.deepDive.all.games,9);assert.equal(x.deepDive.chronologicalOverview.all.games,10);assert.equal(x.deepDive.researchSummary.history.all.games,10);assert.equal(x.deepDive.researchSummary.history.currentRole.games,9);assert.equal(x.deepDive.researchSummary.requestedRoleHistory.all.games,9);assert.equal(x.scenarios.references[1].estimate,25);});
test('small samples and team changes remain explicit',()=>{assert.equal(run(history().slice(0,3),opts).deepDive.status,'INSUFFICIENT_HISTORY');const a=history();a[9].team='11';assert.equal(run(a,opts).scenarios.status,'MIXED_TEAM_WINDOW');assert.equal(run(a,{...opts,customMinutes:66}).reason,'INVALID_INPUT');});

const goalie=(i,team,goalieRole,playerId=1)=>row(i,playerId,{team,goalieRole,role:'GOALIE',position:'G',seconds:goalieRole==='STARTER'?3600:1200,stats:{saves:goalieRole==='STARTER'?25:8,shotsAgainst:goalieRole==='STARTER'?27:9,goalsAgainst:goalieRole==='STARTER'?2:1}});
const reliefOpts={...opts,role:'GOALIE',stat:'saves',line:7.5,goalieRole:'RELIEVER'};
test('goalie team transfer prevents former-team relief evidence from feeding scenario or trait',()=>{
 const a=[...Array.from({length:6},(_,i)=>goalie(i,'10','RELIEVER')),goalie(6,'11','STARTER')];
 const x=run(a,reliefOpts);
 assert.equal(x.deepDive.all.games,6);assert.equal(x.deepDive.chronologicalOverview.all.games,7);
 assert.equal(x.deepDive.roleScope.requestedRoleContext.latestObservedTeam,'11');
 for(const m of [x.scenarios,x.traitMatch]){assert.equal(m.status,'REQUESTED_ROLE_UNOBSERVED_IN_LATEST_TEAM_STINT');assert.equal(m.researchSummary.status,m.status);}
 assert.equal(x.references.filter(r=>r.method!=='Deep Dive').length,0);
 assert.equal(x.hockey.traits.games,0);assert.equal(x.projection_enabled,false);
});
test('goalie returning to earlier team does not resurrect old stint role usage',()=>{
 const a=[...Array.from({length:5},(_,i)=>goalie(i,'10','RELIEVER')),goalie(5,'11','STARTER'),goalie(6,'10','STARTER'),goalie(7,'10','RELIEVER'),goalie(8,'10','RELIEVER')];
 const x=run(a,reliefOpts);
 assert.equal(x.deepDive.all.games,7);assert.equal(x.scenarios.roleContext.latestTeamStintRoleGames,2);
 assert.equal(x.scenarios.status,'INSUFFICIENT_HISTORY');assert.equal(x.hockey.traits.games,2);
 assert.equal(x.scenarios.references,undefined);assert.equal(x.projection_enabled,false);
});
test('unobserved requested role preserves chronological evidence and withholds role references',()=>{
 const a=Array.from({length:6},(_,i)=>goalie(i,'10','STARTER'));
 const x=run(a,reliefOpts);
 assert.equal(x.deepDive.status,'NO_REQUESTED_ROLE_HISTORY');assert.equal(x.deepDive.all.games,0);
 assert.equal(x.deepDive.chronologicalOverview.all.games,6);assert.equal(x.references.length,0);
 assert.equal(x.scenarios.status,'REQUESTED_ROLE_UNOBSERVED_IN_LATEST_TEAM_STINT');
 assert.equal(x.overProbability,null);assert.equal(x.adjustedRange,null);
});
test('latest-team role sample supports all three goalie stats without future leakage',()=>{
 const a=[...Array.from({length:5},(_,i)=>({...goalie(i,'10','RELIEVER'),stats:{saves:20,shotsAgainst:22,goalsAgainst:2}})),...Array.from({length:6},(_,i)=>goalie(i+5,'11','RELIEVER')),goalie(11,'12','STARTER')];
 for(const [stat,expected] of [['saves',8],['shotsAgainst',9],['goalsAgainst',1]]){
  const x=run(a,{...reliefOpts,stat,asOf:'2025-10-12'});
  assert.equal(x.scenarios.roleContext.latestObservedTeam,'11');assert.equal(x.scenarios.roleContext.latestTeamStintRoleGames,6);
  assert.equal(x.deepDive.all.games,11);assert.equal(x.scenarios.status,'HYPOTHETICAL_ICE_TIME');assert.equal(x.scenarios.references[1].estimate,expected);
  assert.equal(x.traitMatch.roleContext.upcomingRoleConfirmed,false);assert.equal(x.projection_enabled,false);
 }
});
test('relief model evidence is diagnostic only, never a research reference or prediction',()=>{
 const a=Array.from({length:6},(_,i)=>goalie(i,'10','RELIEVER'));
 const historic=run(a,reliefOpts),current=run(a,{...reliefOpts,asOf:'2026-12-27'});
 assert.equal(historic.reliefBenchmark.reason,'AUDIT_NOT_YET_AVAILABLE_AS_OF');
 assert.equal(current.reliefBenchmark.status,'PERSONAL_RATE_NOT_IMPROVED');
 assert.ok(current.missing.includes('RELIEF_INDIVIDUAL_RATE_NOT_IMPROVED'));
 assert.ok(current.missing.includes('RELIEF_PROSPECTIVE_CALIBRATION_REQUIRED'));
 assert.deepEqual(current.references,historic.references);
 assert.equal(current.projection_enabled,false);assert.equal(current.overProbability,null);
 assert.equal(run(a,{...reliefOpts,goalieRole:null,asOf:'2026-12-27'}).reliefBenchmark,undefined);
});
