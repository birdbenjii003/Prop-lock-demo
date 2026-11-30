'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaHistoryFoundation}=require('../scripts/nba-history-foundation');
const row={playerId:'123',gameId:'001',name:'Example Player',team:'ATL',opponent:'BOS',date:'2025-01-01',completed:true,minutes:30,points:20,rebounds:5,assists:4,threes:2,steals:1,blocks:0,turnovers:3};
test('core and combination stats preserve recorded zeroes',()=>{
 const r=nbaHistoryFoundation([row]);assert.equal(r.acceptedGames,1);assert.equal(r.profiles.length,11);
 assert.equal(r.profiles.find(p=>p.stat==='Points + Rebounds + Assists').records[0].value,29);
 assert.equal(r.profiles.find(p=>p.stat==='Blocks').records[0].value,0);
});
test('chronological records retain historical team and stable identity',()=>{
 const r=nbaHistoryFoundation([{...row,gameId:'002',date:'2025-02-01',team:'NYK'},row]);
 const p=r.profiles[0];assert.equal(p.playerKey,'nba:123');assert.equal(p.team,'NYK');assert.deepEqual(p.records.map(x=>x.team),['ATL','NYK']);
});
test('duplicates excluded rather than counted twice',()=>{
 const r=nbaHistoryFoundation([row,{...row,points:22}]);assert.equal(r.status,'NO_ELIGIBLE_HISTORY');assert.equal(r.issues.duplicate,1);
});
test('invalid or unfinished games rejected',()=>{
 const r=nbaHistoryFoundation([{...row,completed:false},{...row,date:'2025-02-30'},{...row,opponent:'ATL'},{...row,points:null},{...row,playerId:123},{...row,threes:8}]);assert.equal(r.issues.invalid,6);assert.equal(r.profiles.length,0);
});
test('zero-minute records excluded without interpreting them as played games',()=>{
 const r=nbaHistoryFoundation([{...row,minutes:0,points:0,rebounds:0,assists:0,threes:0,steals:0,blocks:0,turnovers:0}]);assert.equal(r.issues.nonparticipation,1);assert.equal(r.profiles.length,0);
});
test('same name never merges different athlete IDs',()=>{
 const r=nbaHistoryFoundation([row,{...row,playerId:'456'}]);assert.equal(r.profiles.length,22);
});
