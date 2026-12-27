'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/nhl-research.cjs');
const {reliefObservedHistory}=require('../scripts/nhl-relief-observed-history.cjs');
const row=(i,prior=false,goalieRole='RELIEVER',team='10')=>({sport:'NHL',playerId:1,playerKey:'nhl:1',name:'Fixture',role:'GOALIE',position:'G',goalieRole,gameId:String((prior?2024020000:2025020000)+i),date:(prior?'2024':'2025')+'-10-'+String(i+1).padStart(2,'0'),team,opp:'8',venueSide:'home',seconds:goalieRole==='RELIEVER'?1200:3600,stats:goalieRole==='RELIEVER'?{saves:8,shotsAgainst:9,goalsAgainst:1}:{saves:30,shotsAgainst:33,goalsAgainst:3}});
const current=[row(0),row(1),row(2,false,'STARTER')],prior=[row(0,true),row(1,true),row(2,true),row(3,true,'STARTER')];
const archive={status:'VERIFIED_PEER_ARCHIVE',source:'FIXTURE',season:2025,rows:prior};
const opts={playerKey:'nhl:1',role:'GOALIE',goalieRole:'RELIEVER',stat:'saves',line:7.5,asOf:'2025-11-01',opponent:'8',latestTeam:'10'};
test('personal history combines only observed relief rows, preserving current-research workload',()=>{
 const x=run(current,opts,archive),old=run(current,opts);
 const h=x.deepDive.extendedReliefHistory;
 assert.equal(h.combined.games,5);assert.equal(h.combined.average,8);assert.equal(h.combined.minutes.average,20);assert.equal(h.combined.per60,24);assert.equal(h.combined.above,5);
 assert.equal(h.retained.games,2);assert.equal(h.priorSeasonHistory.games,3);assert.equal(x.deepDive.all.games,2);
 assert.deepEqual(x.scenarios,old.scenarios);assert.equal(x.projection_enabled,false);assert.equal(h.entryProbability,null);
 assert.ok(x.references.some(r=>r.label.includes('cross-season relief')&&r.kind==='HISTORICAL'));
});
test('older relief history cannot activate requested role on a different latest team',()=>{
 const a=[row(0,false,'RELIEVER','10'),row(1,false,'RELIEVER','10'),row(2,false,'STARTER','11')];
 const x=run(a,opts,archive);
 assert.equal(x.deepDive.extendedReliefHistory.combined.games,5);
 assert.equal(x.deepDive.extendedReliefHistory.latestObservedTeamHistory.games,0);
 assert.equal(x.scenarios.status,'REQUESTED_ROLE_UNOBSERVED_IN_LATEST_TEAM_STINT');
 assert.ok(!x.references.some(r=>r.label.includes('cross-season relief')));
});
test('strict cutoff, duplicates and limited samples remain explicit',()=>{
 const x=reliefObservedHistory(current,archive,{...opts,asOf:'2024-10-03'});
 assert.equal(x.combined.games,2);assert.equal(x.combined.average,null);
 assert.equal(reliefObservedHistory(current,{...archive,rows:[...prior,prior[0]]},opts).reason,'RELIEF_HISTORY_IDENTITY_CONFLICT');
 assert.equal(reliefObservedHistory(current,null,opts).status,'UNAVAILABLE');
});
