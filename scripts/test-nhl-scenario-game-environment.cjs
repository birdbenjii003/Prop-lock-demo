'use strict';
const assert=require('node:assert/strict');
const {gameEnvironment}=require('./nhl-scenario-game-environment.cjs');
const rows=[];
for(let i=0;i<12;i++){
 const date=new Date(Date.UTC(2025,10,1+i)).toISOString().slice(0,10);
 for(const [team,opp,shots,goals,venueSide] of [['1','2',20,2,i%2?'home':'away'],['2','1',40,4,i%2?'away':'home']])rows.push({role:'GOALIE',playerKey:'nhl:'+team,team,opp,gameId:String(i+1),date,venueSide,goalieRole:'STARTER',seconds:3600,stats:{shotsAgainst:shots,goalsAgainst:goals,saves:shots-goals}});
}
const opts={team:'1',opponent:'2',asOf:'2025-11-13',requestedVenue:'home'};
const q=gameEnvironment(rows,opts);
assert.equal(q.status,'DESCRIPTIVE_GAME_ENVIRONMENT');
assert.equal(q.references.length,3);
assert.equal(q.references[0].teamShots.midpoint,40);
assert.equal(q.references[0].opponentShots.midpoint,20);
assert.equal(q.references[0].combinedShots.midpoint,60);
assert.equal(q.references[0].teamGoals.midpoint,4);
assert.equal(q.references[2].teamGames,6);
assert.equal(q.references[2].opponentGames,6);
assert.equal(q.productionEnabled,false);
assert.equal(q.upcomingVerified,false);
assert.equal(gameEnvironment(rows,{...opts,asOf:'2025-11-04'}).status,'INSUFFICIENT_GAME_ENVIRONMENT');
assert.equal(gameEnvironment(rows,{...opts,opponent:'1'}).status,'MATCHUP_UNAVAILABLE');
assert.equal(gameEnvironment(rows,{...opts,asOf:'2025-02-30'}).status,'INVALID_INPUT');
assert.deepEqual(gameEnvironment([...rows].reverse(),opts),q);
assert.deepEqual(gameEnvironment([...rows,{...rows[0],date:opts.asOf,gameId:'999'}],opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_SCENARIO_GAME_ENVIRONMENT_PASS');
