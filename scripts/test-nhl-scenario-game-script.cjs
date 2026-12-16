'use strict';
const assert=require('node:assert/strict');
const {gameScript}=require('./nhl-scenario-game-script.cjs');
const own=[],rows=[];
for(let i=0;i<13;i++){
 const date=new Date(Date.UTC(2025,10,1+i)).toISOString().slice(0,10),gameId=String(i+1),high=i<6;
 const g={playerKey:'nhl:1',role:'SKATER',position:'C',team:'1',opp:'2',gameId,date,venueSide:'home',seconds:high?1200:900,stats:{shots:high?6:2}};
 own.push(g);rows.push(g);
 for(const [team,opp,shots,goals,venueSide] of [['1','2',high?30:25,high?2:1,'home'],['2','1',high?42:23,high?5:2,'away']]){
  if(i===12&&team==='2')continue;
  rows.push({playerKey:'nhl:'+(team==='1'?100:200),role:'GOALIE',goalieRole:'STARTER',team,opp,gameId,date,venueSide,seconds:3600,stats:{shotsAgainst:shots,goalsAgainst:goals,saves:shots-goals}});
 }
}
const opts={role:'SKATER',stat:'shots',line:3.5,asOf:'2025-11-14',opponent:'2'};
const q=gameScript(own,rows,opts);
assert.equal(q.status,'DESCRIPTIVE_GAME_OUTCOME_ENVIRONMENT');
assert.equal(q.acceptedGames,12);assert.equal(q.rejectedGames,1);
for(const [axis,level] of [['goalie_facing_goal_margin','positive'],['goalie_facing_total_goals','high'],['goalie_facing_shot_margin','positive'],['goalie_facing_total_shots','high']]){
 const t=q.cases.find(r=>r.axis===axis&&r.level===level);
 assert.equal(t.matched.games,6);assert.equal(t.other.games,6);
 assert.equal(t.matched.production.mean,6);assert.equal(t.other.production.mean,2);
 assert.equal(t.delta,4);assert.equal(t.minutesDelta,5);
 assert.equal(t.matched.lineComparison.above,6);
}
assert.deepEqual(q.direct,q.cases);
assert.deepEqual(q.directCoverage,{windowGames:13,acceptedGames:12});
assert.equal(q.productionEnabled,false);assert.equal(q.scoreStateVerified,false);
assert.equal(gameScript(own,rows,{...opts,asOf:'2025-11-04'}).status,'INSUFFICIENT_GAME_ENVIRONMENT');
assert.equal(gameScript(own,rows,{...opts,opponent:'3'}).direct[0].matched.games,0);
assert.deepEqual(gameScript([...own].reverse(),[...rows].reverse(),opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_SCENARIO_GAME_SCRIPT_PASS');
