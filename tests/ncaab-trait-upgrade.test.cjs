'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {archetype,compareStyle,styleSample,relativeOpponent,appearanceGaps}=require('../scripts/ncaab-trait-upgrade.cjs');
const rows=Array.from({length:5},(_,i)=>({gameId:String(i+1),date:'2026-11-0'+(i+1),team:'1',minutes:20,points:12,threes:2,rebounds:4,assists:2,steals:1,blocks:0,turnovers:1,shooting:{fgMade:5,fgAttempts:10,threeMade:2,threeAttempts:5,ftMade:0,ftAttempts:2}}));
test('same production can hide different shot mix; no invented position or future evidence',()=>{
 const a=archetype(rows,'2026-11-06');assert.equal(a.status,'OBSERVED_STYLE_PROFILE');assert.equal(a.shotMix.threeShare,.5);assert.equal(a.per40.fieldGoalAttempts,20);assert.equal(a.verifiedPosition,false);
 const b=archetype(rows.map(r=>({...r,shooting:{...r.shooting,threeAttempts:2}})),'2026-11-06');assert.equal(compareStyle(a,b).matches,false);assert.equal(compareStyle(a,a).matches,true);
 assert.equal(archetype(rows,'2026-11-05').status,'INSUFFICIENT_ARCHETYPE_EVIDENCE');assert.equal(archetype(rows.map((r,i)=>i? r:{...r,shooting:undefined}),'2026-11-06').status,'INSUFFICIENT_ARCHETYPE_EVIDENCE');
});
test('style sample retains original peer gates and withholds small samples',()=>{
 const a=Array.from({length:15},(_,i)=>({playerKey:String(i%5),gameId:String(Math.floor(i/5)+i%5),value:10,baseline:8}));
 assert.equal(styleSample(a).meanDelta,2);assert.equal(styleSample(a.slice(0,14)).meanDelta,null);assert.equal(styleSample(a.map(r=>({...r,gameId:'1'}))).average,null);
});
test('relative opponent context uses each exposed team earlier totals; future/sparse evidence withheld',()=>{
 const index=new Map(),opps=[];
 for(let i=0;i<5;i++){const team=String(2+i%3),date='2026-11-1'+i;opps.push({gameId:String(i),date,opponent:team,sourceAllowed:{Points:{value:65}}});if(!index.has(team))index.set(team,Array.from({length:5},(_,j)=>({date:'2026-11-0'+(j+1),sourceProduced:{Points:{value:70}}})));}
 index.set('1',opps);const q=relativeOpponent(index,'1','Points','2026-11-20');assert.equal(q.meanDelta,-5);assert.equal(q.pairedGames,5);assert.equal(q.distinctTeams,3);assert.equal(q.automaticAdjustment,null);
 assert.equal(relativeOpponent(index,'1','Points','2026-11-13').meanDelta,null);
});
test('appearance gaps are observed, not confirmed rest',()=>{
 const q=appearanceGaps(rows,'2026-11-07',a=>({games:a.length}));assert.equal(q.daysSinceLastObservedAppearance,2);assert.equal(q.byPreviousAppearanceGap.oneDay.games,4);assert.equal(q.verifiedTeamRest,false);
});
