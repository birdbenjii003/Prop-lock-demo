'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {normalized,verifiedRecovery,validateEntry,manifest}=require('../scripts/nhl-goalie-gap-recovery.cjs');
const {run}=require('../scripts/nhl-research.cjs');
test('pinned events preserve 30 source rows and correct two exact current boxes',()=>{
 assert.equal(manifest.entries.length,32);assert.equal(manifest.entries.reduce((n,e)=>n+validateEntry(e),0),31);
 const recovered=manifest.entries.map(normalized);assert.ok(recovered.every(verifiedRecovery));
 const d=recovered.find(r=>r.gameId==='2026020426'),l=recovered.find(r=>r.gameId==='2026020349');
 assert.deepEqual(d.stats,{saves:27,shotsAgainst:32,goalsAgainst:5});
 assert.deepEqual(l.stats,{saves:18,shotsAgainst:20,goalsAgainst:3});
 assert.deepEqual(l.goalieEventRecovery.originalStats,{saves:17,shotsAgainst:19,goalsAgainst:3});
 const a=recovered.find(r=>r.gameId==='2025020307');
 assert.deepEqual(a.stats,{saves:28,shotsAgainst:29,goalsAgainst:2});
 const opts={playerKey:a.playerKey,role:'GOALIE',goalieRole:'STARTER',stat:'saves',line:27.5,opponent:a.opp,asOf:'2026-12-27'};
 const q=run([a],opts);assert.notEqual(q.status,'UNAVAILABLE');assert.equal(q.deepDive.all.average,28);assert.equal(q.goalieSourceReconciliation.marketSettlementVerified,false);assert.equal(q.projection_enabled,false);
 for(const invalid of [{...a,gameId:'2025020308'},{...a,seconds:a.seconds+1},{...a,stats:{...a.stats,saves:29}},{...a,goalieEventRecovery:{...a.goalieEventRecovery,eventSha256:'a'.repeat(64)}},{...a,goalieEventRecovery:undefined}]){assert.equal(verifiedRecovery(invalid),false);assert.equal(run([invalid],opts).reason,'HISTORY_CONFLICT');}
 assert.equal(run([a],{...opts,asOf:a.date}).reason,'PLAYER_HISTORY_UNAVAILABLE');
});
