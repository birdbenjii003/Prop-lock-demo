'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reconcile}=require('../scripts/mlb-encounter-reconciliation.cjs');
const row={role:'BATTER',playerKey:'mlb:12',playerId:12,gameId:'100',date:'2026-08-01',team:'111',opp:'147',stats:{plateAppearances:4,atBats:3,hits:1,totalBases:2,homeRuns:0,walks:1,strikeouts:1}};
const plays=['double','walk','strikeout','field_out'].map((eventType,index)=>({gameId:100,date:row.date,batterId:12,battingTeam:111,pitchingTeam:147,eventType,index}));
test('recognized events reconcile all seven official counts',()=>{const x=reconcile([row],plays)[0];assert.equal(x.status,'COUNTS_RECONCILED');assert.deepEqual(x.counts,row.stats);});
test('unknown outcomes and duplicate indices withhold evidence',()=>{const x=reconcile([row],[...plays,{...plays[0],index:4,eventType:'unknown'}])[0];assert.equal(x.status,'WITHHELD');assert.equal(x.unknown.unknown,1);assert.equal(reconcile([row],[...plays,plays[0]])[0].duplicate,true);});
test('wrong opponent and game date cannot contribute',()=>{const a=plays.map((p,i)=>i===0?{...p,pitchingTeam:108}:p);assert.equal(reconcile([row],a)[0].status,'WITHHELD');assert.equal(reconcile([row],plays.map(p=>({...p,date:'2026-08-02'})))[0].counts.plateAppearances,0);});
test('matching appearances alone cannot hide statistical conflicts',()=>{const x=reconcile([{...row,stats:{...row.stats,totalBases:1}}],plays)[0];assert.deepEqual(x.mismatches,[{field:'totalBases',observed:2,official:1}]);assert.equal(x.status,'WITHHELD');});
