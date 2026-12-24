'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {inspect,sourceUrl}=require('../scripts/nhl-relief-goalie-source-probe.cjs');
const row={gameId:2025020001,playerId:42,gamesPlayed:1,gamesStarted:0,saves:4,shotsAgainst:5,goalsAgainst:1};
const old={gameId:'2025020001',playerId:42,role:'GOALIE',goalieRole:'RELIEVER',stats:{saves:4,shotsAgainst:5,goalsAgainst:1}};
test('exact box match and no promotion',()=>{const q=inspect({data:[row],total:1},[old],[{gameId:row.gameId}]);assert.equal(q.comparisons.exactCounts,1);assert.equal(q.verifiedOutcomesAdded,0);assert.equal(q.retainedReliefMissing,0);});
test('invalid roles, duplicate identities and conflicting stat triplets withheld',()=>{const q=inspect({data:[row,row,{...row,playerId:43,gamesStarted:1},{...row,playerId:44,saves:6}],total:4},[],[]);assert.equal(q.validRows,1);assert.equal(q.issues.DUPLICATE_GAME_PLAYER,1);assert.equal(q.issues.SOURCE_FILTER_NOT_RELIEVER,1);assert.equal(q.issues.SOURCE_STAT_CONFLICT,1);});
test('query scope bounded',()=>{const u=sourceUrl();assert.equal(u.hostname,'api.nhle.com');assert.equal(u.searchParams.get('limit'),'500');assert.equal(u.searchParams.get('factCayenneExp'),'gamesPlayed=1 and gamesStarted=0');});
