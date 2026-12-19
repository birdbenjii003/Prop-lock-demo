'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createResultGrader}=require('../scripts/ncaab-result-grade.cjs');
const row={sport:'NCAAB',provider:'ESPN',playerId:'12',playerKey:'ncaab:espn:12',name:'Example',gameId:'100',date:'2025-11-10',start:'2025-11-10T20:00:00.000Z',team:'1',opponent:'2',completed:true,minutes:24,points:12,rebounds:5,assists:3,threes:2,steals:1,blocks:0,turnovers:2};
const q={sport:'NCAAB',playerKey:row.playerKey,gameId:row.gameId,team:row.team,opponent:row.opponent,stat:'Points',line:10.5,start:row.start,recordedAt:'2025-11-10T19:00:00.000Z',source:'MANUAL_UNVERIFIED'};
const grade=(changes={},rows=[row])=>createResultGrader(rows).grade({...q,...changes});
test('exact result compares over, under and push without settlement',()=>{
 assert.equal(grade().comparison,'OVER');assert.equal(grade({line:12.5}).comparison,'UNDER');assert.equal(grade({line:12}).comparison,'PUSH');
 const g=grade();assert.equal(g.verifiedMarket,false);assert.equal(g.verifiedCaptureTime,false);assert.equal(g.settlement,false);assert.equal(g.projection_enabled,false);
});
test('all eleven supported stat mappings compare exact final totals',()=>{
 const values={'Points':12,'Rebounds':5,'Assists':3,'Three Pointers Made':2,'Steals':1,'Blocks':0,'Turnovers':2,'Points + Rebounds + Assists':20,'Points + Rebounds':17,'Points + Assists':15,'Rebounds + Assists':8};
 for(const [stat,line] of Object.entries(values)){const r=grade({stat,line,source:'SYNTHETIC_AUDIT'});assert.equal(r.value,line);assert.equal(r.comparison,'PUSH');}
});
test('no name fallback or wrong event, team, opponent, schedule',()=>{
 for(const changes of [{gameId:'101'},{playerKey:'ncaab:espn:13'},{team:'3'},{opponent:'3'},{start:'2025-11-10T21:00:00.000Z'}])assert.equal(grade(changes).status,'UNAVAILABLE');
});
test('reject malformed markets and post-start timestamps',()=>{
 for(const changes of [{line:NaN},{line:-1},{line:2.25},{line:'12'},{stat:'toString'},{sport:'NBA'},{source:'SPORTSBOOK'},{recordedAt:q.start},{recordedAt:'2025-11-10T22:00:00.000Z'}])assert.equal(grade(changes).status,'UNAVAILABLE');
});
test('absence, duplicates, nonparticipation, unfinished and invalid stats fail closed',()=>{
 for(const rows of [[],[row,row],[{...row,minutes:0}],[{...row,completed:false}],[{...row,points:null}],[{...row,start:'not a date'}]]){const r=grade({},rows);assert.equal(r.status,'UNAVAILABLE');assert.equal(r.comparison,null);}
});
