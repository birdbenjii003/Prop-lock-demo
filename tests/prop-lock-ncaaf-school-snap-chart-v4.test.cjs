'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{recover,schoolKey}=require('../scripts/prop-lock-ncaaf-school-snap-chart-v4.cjs');
const r={name:'Rob Billings',jersey:14,snaps:12},g={id:'3',date:'2024-10-01'},p={id:'9',team:'228',names:new Set(['robbillingsiv']),jerseys:new Set([14]),normalized:true,notPlayed:false},season=[{...p,gameId:'1',date:'2024-09-01'},{...p,gameId:'2',date:'2024-09-10'}],failed={status:'SEASON_EXACT_NAME_NOT_FOUND'};
test('documented suffix alias needs unique exact provider ID and two normalized appearances',()=>{
 const q=recover(r,g,[],season,failed);assert.equal(q.playerKey,'ncaaf:espn:9');assert.equal(q.eligibleForCalibration,false);assert.equal(q.identityPolicy,'EXPLICIT_SUFFIX_ALIAS_WITH_TWO_GAME_PROOF');
 assert.equal(recover(r,g,[],season.slice(0,1),failed),null);assert.equal(recover(r,g,[],[...season,{...p,id:'other'}],failed),null);
 assert.equal(recover(r,g,[{...p,notPlayed:true}],season,failed),null);assert.equal(recover(r,g,[{...p,team:'9'}],season,failed),null);
 assert.equal(recover(r,g,[],season,{status:'SAME_GAME_CONTRADICTION'}),null);assert.equal(recover({...r,jersey:15},g,[],season,failed),null);
});
test('school-only identities segregated by year and jersey',()=>{assert.equal(schoolKey(2024,r),schoolKey('2024',r));assert.notEqual(schoolKey(2024,r),schoolKey(2025,r));assert.notEqual(schoolKey(2024,r),schoolKey(2024,{...r,jersey:15}));assert.match(schoolKey(2024,r),/^ncaaf:school:228:2024:/);});
