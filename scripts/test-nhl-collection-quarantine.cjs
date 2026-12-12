'use strict';
const assert=require('node:assert/strict');
const {collect,arithmeticConflict,pendingReason,pendingSkaterReason}=require('./nhl-history-foundation.cjs');
const g={gameId:2025020208,date:'2025-11-03',home:18,away:10};
const skater=id=>({playerId:id,name:{default:'Skater'},toi:'20:00',position:'C',goals:0,assists:0,points:0,sog:3,hits:0,blockedShots:0,pim:0,powerPlayGoals:0});
const goalie=(id,toi,starter,saveShotsAgainst,goalsAgainst)=>({playerId:id,name:{default:'Goalie'},toi,starter,saveShotsAgainst,goalsAgainst});
const raw={id:g.gameId,gameDate:g.date,gameType:2,gameState:'OFF',homeTeam:{id:18},awayTeam:{id:10},playerByGameStats:{homeTeam:{forwards:[skater(1)],defense:[],goalies:[goalie(8481020,'61:12',true,'22/24',3),goalie(8477424,'00:00',false,'0/0',0)]},awayTeam:{forwards:[skater(2)],defense:[],goalies:[goalie(3,'61:12',true,'30/34',4)]}}};
(async()=>{
 const cache=new Map();
 const x=await collect([g],{load:async()=>raw,cache,quarantine:true});
 assert.deepEqual(x.partial,[g.gameId]);assert.equal(x.completed.length,0);assert.equal(x.failures.length,0);assert.equal(x.rows.length,3);
 assert.ok(!x.rows.some(r=>r.playerId===8481020));assert.equal(x.withheld[0].reason,pendingReason);assert.equal(x.withheld[0].sourceEvidence.stats.saves,22);
 const strict=await collect([g],{load:async()=>raw});assert.equal(strict.failures.length,1);
 const reused=await collect([g],{load:async()=>{throw Error('Unexpected fetch');},cache,quarantine:true});assert.equal(reused.requests,0);assert.deepEqual(reused.partial,[g.gameId]);
 for(const patch of [{saveShotsAgainst:'21/24',goalsAgainst:5},{saveShotsAgainst:'22/24',goalsAgainst:null},{starter:false},{toi:'20:00'}]){
  const bad=structuredClone(raw);Object.assign(bad.playerByGameStats.homeTeam.goalies[0],patch);
  const y=await collect([g],{load:async()=>bad,quarantine:true});assert.equal(y.failures.length,1);assert.equal(y.rows.length,0);
 }
 const mixed=structuredClone(raw);mixed.playerByGameStats.awayTeam.forwards.push({...skater(4),points:9});
 const rejected=await collect([g],{load:async()=>mixed,quarantine:true});
 assert.equal(rejected.failures.length,1);assert.equal(rejected.rows.length,0);
 const invalid=rejected.withheld.find(r=>r.reason==='INVALID_SKATER_STATS');
 assert.equal(invalid.playerId,4);assert.equal(invalid.sourceEvidence.stats.points,9);
 assert.ok(rejected.withheld.some(r=>r.reason===pendingReason));
 const paired=structuredClone(raw);
 paired.playerByGameStats.awayTeam.forwards.push({...skater(5),goals:1,assists:1,points:2,sog:0});
 const p=await collect([g],{load:async()=>paired,quarantine:true});
 assert.equal(p.failures.length,0);assert.deepEqual(p.partial,[g.gameId]);assert.equal(p.rows.length,3);
 assert.ok(!p.rows.some(r=>r.playerId===5||r.playerId===8481020));
 assert.equal(p.withheld.find(r=>r.playerId===5).reason,pendingSkaterReason);
 assert.equal(p.withheld.find(r=>r.playerId===5).sourceEvidence.pairedGoalieId,8481020);
 const unpaired=structuredClone(paired);
 unpaired.playerByGameStats.homeTeam.goalies[0].saveShotsAgainst='21/24';
 assert.equal((await collect([g],{load:async()=>unpaired,quarantine:true})).failures.length,1);
 const wrong=structuredClone(paired);wrong.playerByGameStats.awayTeam.forwards[1].points=9;
 assert.equal((await collect([g],{load:async()=>wrong,quarantine:true})).failures.length,1);
 const strictPair=await collect([g],{load:async()=>paired});assert.equal(strictPair.failures.length,1);
 console.log('NHL_COLLECTION_QUARANTINE_PASS');
})().catch(e=>{console.error(e);process.exitCode=1;});
