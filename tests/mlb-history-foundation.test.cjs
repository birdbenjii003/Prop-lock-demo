'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {schedule,normalize,outs}=require('../scripts/mlb-history-foundation.cjs');
const g={gameId:100,date:'2026-09-01',home:147,away:111};
const batting={plateAppearances:4,atBats:3,hits:1,totalBases:2,homeRuns:0,runs:1,rbi:1,baseOnBalls:1,strikeOuts:1,stolenBases:0};
const pitching={inningsPitched:'5.2',battersFaced:24,strikeOuts:6,hits:4,baseOnBalls:2,earnedRuns:1};
function box(){return {teams:Object.fromEntries(['home','away'].map((side,i)=>{const playerId=10+i;return [side,{team:{id:g[side]},batters:[playerId],pitchers:[playerId],players:{['ID'+playerId]:{person:{id:playerId,fullName:'Fixture '+i},stats:{batting:{...batting},pitching:{...pitching}}}}}]}))};}
test('innings are outs, not decimals',()=>{assert.equal(outs('5.2'),17);assert.equal(outs('0.1'),1);assert.equal(outs('5.3'),null);assert.equal(outs(5.2),null);});
test('two-way player records remain distinct and opponent identity preserved',()=>{const x=normalize(box(),g);assert.equal(x.rows.length,4);assert.equal(x.rows[0].playerKey,'mlb:10');assert.equal(x.rows[0].opp,'111');assert.equal(x.rows[1].stats.outs,17);assert.equal(x.withheld.length,0);});
test('missing fields and zero opportunities withheld, not imputed',()=>{const b=box();b.teams.home.players.ID10.stats.batting.plateAppearances=0;b.teams.home.players.ID10.stats.pitching.strikeOuts=undefined;const x=normalize(b,g);assert.equal(x.rows.length,2);assert.equal(x.withheld.length,2);});
test('identity and duplicate conflicts fail closed',()=>{const b=box();b.teams.home.batters.push(10);assert.throws(()=>normalize(b,g),/identity/);const c=box();c.teams.away.team.id=999;assert.throws(()=>normalize(c,g),/team/);});
test('only completed regular-season games selected; duplicate final game rejected',()=>{const a={gamePk:100,officialDate:g.date,gameType:'R',status:{abstractGameState:'Final',codedGameState:'F'},teams:{home:{team:{id:147}},away:{team:{id:111}}}};assert.deepEqual(schedule({dates:[{games:[a,{...a,gamePk:101,status:{abstractGameState:'Live'}},{...a,gamePk:102,gameType:'S'}]}]}),[g]);assert.throws(()=>schedule({dates:[{games:[a,a]}]}),/identity/);});
