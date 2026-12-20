'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {choose,audit}=require('../scripts/multisport-retained-audit.cjs');
const rows=Array.from({length:6},(_,i)=>({playerId:'1',name:'Fixture',gameId:String(i+1),date:'2025-11-0'+(i+1),team:'ATL',opponent:'BOS',completed:true,minutes:25,points:12,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}));
test('retained audit uses all NBA stat categories and actual workspace, separates three methods',()=>{
 const result=audit('NBA',{source:'TEST_ONLY_FIXTURE',data:{rows}});
 assert.equal(result.status,'RETAINED_BOUNDED_INTEGRATION_PASS');assert.equal(result.statCategories.length,11);assert.equal(result.searches,11);assert.equal(result.combinedReports,11);assert.equal(result.individualReports,33);assert.equal(result.predictionsEnabled,false);assert.equal(result.cut.asOf,'2025-11-07');
});
test('empty source is not marked validated; candidates stay role-qualified',()=>{
 assert.deepEqual(choose('MLB',{rows:[]}),[]);
 const deep=Array.from({length:5},(_,i)=>({playerKey:'nhl:1',role:'SKATER',gameId:String(i),date:'2025-11-0'+(i+1),team:'10',opp:'8',stats:{shots:3}}));
 const shallow={...deep[0],playerKey:'nhl:2'};
 const a=choose('NHL',{rows:[...deep,shallow]});assert.equal(a.length,2);assert.ok(a.every(x=>x.role==='SKATER'&&x.stat==='shots'));assert.deepEqual(a.map(x=>x.depth),[5,1]);
});
