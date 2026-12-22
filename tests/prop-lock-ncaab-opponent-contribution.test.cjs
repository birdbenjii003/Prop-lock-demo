'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {adjust,compare}=require('../scripts/prop-lock-ncaab-opponent-contribution.cjs');
const {relativeOpponent}=require('../scripts/ncaab-trait-upgrade.cjs');
const context={status:'OBSERVED_RELATIVE_OPPONENT_CONTEXT',pairedGames:5,distinctTeams:3,meanDelta:-10,averagePriorProduction:100};
test('team context is bounded and does not replace missing strict player evidence',()=>{
 assert.deepEqual(adjust(20,{...context,pairedGames:4}),{eligible:false,value:20,relativeAdjustment:null});
 assert.equal(adjust(20,{...context,distinctTeams:2}).eligible,false);
 assert.equal(adjust(20,{...context,averagePriorProduction:0}).eligible,false);
 assert.equal(adjust(20,context).value,19.5);
 assert.equal(adjust(20,{...context,meanDelta:1000}).relativeAdjustment,.0875);
});
test('opponent source context uses only games before target and prior production before each paired game',()=>{
 const index=new Map(),stat='Points',dates=Array.from({length:12},(_,i)=>'2026-12-'+String(i+1).padStart(2,'0'));
 for(const t of ['1','2','3'])index.set(t,dates.slice(0,5).map((date,i)=>({date,gameId:t+i,sourceProduced:{Points:{value:100}}})));
 index.set('99',dates.slice(5,11).map((date,i)=>({date,gameId:'99'+i,opponent:String(i%3+1),sourceAllowed:{Points:{value:90}}})));
 const before=relativeOpponent(index,'99',stat,dates[10]);assert.equal(before.pairedGames,5);assert.equal(before.meanDelta,-10);
 index.get('99').at(-1).sourceAllowed.Points.value=200;assert.deepEqual(relativeOpponent(index,'99',stat,dates[10]),before);
 assert.equal(relativeOpponent(index,'99',stat,dates[9]).status,'INSUFFICIENT_RELATIVE_OPPONENT_SAMPLE');
});
test('comparison does not publish paired metrics for tiny or concentrated samples',()=>{
 const rows=Array.from({length:100},(_,i)=>({gameId:'one',playerKey:String(i),actual:10,deepScenario:12,teamContext:{eligible:true,value:11}}));
 assert.equal(compare(rows).paired,null);assert.equal(compare(rows).aggregate,null);
 const valid=rows.map((r,i)=>({...r,gameId:String(i)}));assert.deepEqual(compare(valid).paired,{referenceMAE:2,candidateMAE:1});
});
