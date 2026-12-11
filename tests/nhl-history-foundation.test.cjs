'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {schedule,normalize,toi,collect}=require('../scripts/nhl-history-foundation.cjs');
const g={gameId:2025020001,date:'2025-10-07',home:10,away:8};
const skater=id=>({playerId:id,name:{default:'Skater '+id},position:'C',toi:'18:23',goals:1,assists:1,points:2,sog:4,hits:2,blockedShots:1,pim:0,powerPlayGoals:0});
const goalie=id=>({playerId:id,name:{default:'Goalie '+id},toi:'60:00',starter:true,saveShotsAgainst:'25/27',goalsAgainst:2});
const side=(a,b)=>({forwards:[skater(a)],defense:[],goalies:[goalie(b)]});
const feed=(x=g)=>({id:x.gameId,gameDate:x.date,gameType:2,gameState:'OFF',homeTeam:{id:x.home},awayTeam:{id:x.away},playerByGameStats:{homeTeam:side(1,2),awayTeam:side(3,4)}});
test('completed regular season schedule only; duplicate identities rejected',()=>{assert.deepEqual(schedule({games:[feed(),{...feed(),id:2,gameState:'FUT'},{...feed(),id:3,gameType:3}]}),[g]);assert.throws(()=>schedule({games:[feed(),feed()]}),/identity/);});
test('time on ice and verified skater and goalie evidence',()=>{assert.equal(toi('18:23'),1103);assert.equal(toi('18:60'),null);const x=normalize(feed(),g);assert.equal(x.rows.length,4);assert.equal(x.rows[0].stats.shots,4);assert.equal(x.rows[1].stats.saves,25);assert.equal(x.rows[1].goalieRole,'STARTER');assert.equal(x.rows[1].opp,'8');});
test('unused backup goalie and missing stats do not become zero performance',()=>{const f=feed();f.playerByGameStats.homeTeam.goalies.push({...goalie(5),toi:'00:00'});delete f.playerByGameStats.awayTeam.forwards[0].hits;const x=normalize(f,g);assert.equal(x.rows.length,3);assert.deepEqual(x.withheld.map(r=>r.reason),['NO_ICE_TIME','INVALID_SKATER_STATS']);});
test('wrong game, duplicated identity and conflicting statistics rejected or withheld',()=>{assert.throws(()=>normalize(feed(),{...g,away:9}),/identity/);const f=feed();f.playerByGameStats.awayTeam.forwards[0].playerId=1;assert.throws(()=>normalize(f,g),/identity/);const a=feed();a.playerByGameStats.homeTeam.goalies[0].goalsAgainst=3;assert.equal(normalize(a,g).withheld[0].reason,'INVALID_GOALIE_STATS');});
test('bounded collection, cache reuse, missing coverage and no fabricated rows',async()=>{const games=[g,{...g,gameId:g.gameId+1}],cache=new Map();let calls=0;const load=async g=>{calls++;return feed(g);};const a=await collect(games,{load,cache,limit:1});assert.equal(a.completed.length,1);assert.equal(a.missing.length,1);const b=await collect(games,{load,cache,limit:1});assert.equal(b.completed.length,2);assert.equal(b.reused,1);assert.equal(calls,2);assert.equal(b.seasonCompletenessVerified,false);});
test('incomplete role evidence quarantines a game',async()=>{const f=feed();f.playerByGameStats.awayTeam.goalies=[];const x=await collect([g],{load:async()=>f});assert.equal(x.rows.length,0);assert.equal(x.failures.length,1);});

test('documented own-goal conflict retains valid skaters but never accepts conflicting goalie counts',async()=>{
 const game={gameId:2025020307,date:'2025-11-18',home:10,away:19};
 const f=feed(game);
 f.playerByGameStats.homeTeam.goalies=[{...goalie(8483710),toi:'00:00',starter:false,saveShotsAgainst:'0/0',goalsAgainst:0},{...goalie(8479361),toi:'64:06',saveShotsAgainst:'28/29',goalsAgainst:2}];
 const x=await collect([game],{load:async()=>f});
 assert.deepEqual(x.completed,[]);assert.deepEqual(x.partial,[game.gameId]);assert.deepEqual(x.missing,[game.gameId]);assert.equal(x.failures.length,0);assert.equal(x.rows.length,3);assert.ok(!x.rows.some(r=>r.playerId===8479361));assert.ok(x.withheld.some(r=>r.reason==='DOCUMENTED_OWN_GOAL_SOURCE_CONFLICT'));
 f.playerByGameStats.homeTeam.goalies[1].goalsAgainst=3;
 const y=await collect([game],{load:async()=>f});assert.equal(y.failures.length,1);assert.equal(y.rows.length,0);assert.deepEqual(y.partial,[]);
});
