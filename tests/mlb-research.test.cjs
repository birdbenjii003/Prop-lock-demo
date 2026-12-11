'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/mlb-research.cjs');
const row=(id,i,role='BATTER',opp='111',hits=1)=>({sport:'MLB',playerKey:'mlb:'+id,playerId:id,name:'Fixture '+id,role,gameId:String(id*100+i),date:'2026-08-'+String(i+1).padStart(2,'0'),team:'147',opp,stats:role==='BATTER'?{plateAppearances:4,atBats:4,hits,totalBases:hits,homeRuns:0,runs:1,rbi:1,walks:0,strikeouts:1,stolenBases:0}:{outs:15,battersFaced:20,strikeouts:5,hitsAllowed:4,walksAllowed:1,earnedRuns:2}});
const own=Array.from({length:10},(_,i)=>row(1,i));
const opts={playerKey:'mlb:1',role:'BATTER',stat:'hits',line:1.5,asOf:'2026-09-01',opponent:'111'};
test('historical and hypothetical evidence remain distinct; missing traits explicit',()=>{const x=run(own,opts);assert.equal(x.deepDive.all.average,1);assert.equal(x.deepDive.all.below,10);assert.equal(x.scenarios.rate,.25);assert.equal(x.traitMatch.status,'INSUFFICIENT_PEER_SAMPLE');assert.ok(x.missing.includes('TRAIT_SAMPLE_OR_CONTEXT'));assert.equal(x.overProbability,null);assert.equal(x.projection_enabled,false);});
test('chronological comparable peer sample and conflicts',()=>{const peers=Array.from({length:5},(_,j)=>Array.from({length:8},(_,i)=>row(j+2,i,'BATTER',i<5?'108':'111',i<5?1:2))).flat();const x=run([...own,...peers],opts);assert.equal(x.traitMatch.status,'DESCRIPTIVE_PEER_MATCH');assert.equal(x.traitMatch.sample.games,15);assert.equal(x.traitMatch.sample.average,2);assert.ok(x.flags.includes('HISTORICAL_REFERENCES_STRADDLE_LINE'));});
test('role-specific stats and combination stats',()=>{const pitchers=Array.from({length:10},(_,i)=>({...row(1,i,'PITCHER'),pitchingRole:'STARTER'}));const x=run([...own,...pitchers],{...opts,role:'PITCHER',pitchingRole:'STARTER',stat:'strikeouts',line:5.5});assert.equal(x.deepDive.all.average,5);assert.equal(x.scenarios.unit,'battersFaced');assert.equal(run(own,{...opts,stat:'hitsRunsRbi'}).deepDive.all.average,3);assert.equal(run(own,{...opts,stat:'outs'}).status,'UNAVAILABLE');});
test('cutoff, duplicates, invalid stats and insufficient history',()=>{assert.equal(run(own,{...opts,asOf:'2026-08-05'}).deepDive.status,'INSUFFICIENT_HISTORY');assert.equal(run([...own,own[0]],opts).reason,'HISTORY_CONFLICT');const bad=structuredClone(own);bad[0].stats.hits=5;assert.equal(run(bad,opts).reason,'HISTORY_CONFLICT');assert.equal(run(own,{...opts,customExposure:-1}).reason,'INVALID_INPUT');});
test('custom opportunities do not change historical evidence',()=>{const x=run(own,{...opts,customExposure:8});assert.equal(x.deepDive.all.average,1);assert.equal(x.scenarios.references.at(-1).estimate,2);assert.ok(x.flags.includes('CONDITIONAL_REFERENCES_STRADDLE_LINE'));});

test('pitching role selection never mixes starts and relief or falls back on unknown roles',()=>{
 const starts=Array.from({length:5},(_,i)=>({...row(1,i,'PITCHER'),pitchingRole:'STARTER'}));
 const relief=Array.from({length:5},(_,i)=>({...row(1,i+5,'PITCHER'),pitchingRole:'RELIEVER',stats:{...row(1,i,'PITCHER').stats,outs:3,battersFaced:4,strikeouts:1}}));
 const o={...opts,role:'PITCHER',stat:'strikeouts'};
 const x=run([...starts,...relief],{...o,pitchingRole:'STARTER'});
 assert.equal(x.deepDive.all.games,5);assert.equal(x.deepDive.all.average,5);assert.equal(x.scenarios.references[0].estimate,5);
 assert.equal(run([...starts,...relief],{...o,pitchingRole:'RELIEVER'}).deepDive.all.average,1);
 assert.equal(run([...starts,...relief],o).scenarios.status,'PITCHING_ROLE_REQUIRED');
 assert.equal(run(relief,{...o,pitchingRole:'STARTER'}).scenarios.status,'INSUFFICIENT_HISTORY');
});
test('starter hand splits require exact opposing game identity and exclude ambiguous matches',()=>{
 const {starterHandSplits}=require('../scripts/mlb-handedness.cjs');
 const bats=own.slice(0,6);
 const pitchers=bats.map((r,i)=>({...r,playerKey:'mlb:2',role:'PITCHER',team:r.opp,opp:r.team,pitchingRole:'STARTER',throwsHand:'L'}));
 const x=starterHandSplits([...bats,...pitchers,{...pitchers[5],playerKey:'mlb:3'}],opts);
 assert.equal(x.splits.L.games,5);assert.equal(x.splits.L.average,1);assert.equal(x.unknown,1);
 assert.equal(x.scope,'WHOLE_GAME_BY_OPPOSING_STARTER_HAND');
});
