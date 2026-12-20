'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWorkspace,METHODS}=require('../scripts/ncaab-research-workspace.cjs');
const {NBA_STATS}=require('../scripts/nba-history-foundation');
const rows=[];for(let i=0;i<7;i++)for(let p=1;p<=12;p++){const team=p<=6?'1':'2';rows.push({sport:'NCAAB',provider:'ESPN',playerId:String(p),playerKey:'ncaab:espn:'+p,name:p<=2?'Same Name':'Player '+p,gameId:String(1000+i),date:'2025-11-'+String(i+1).padStart(2,'0'),team,opponent:team==='1'?'2':'1',venueSide:team==='1'?'home':'away',completed:true,minutes:20+i,points:12,rebounds:p%5,assists:i%4,threes:2,steals:1,blocks:1,turnovers:2});}
const w=createWorkspace({rows}),input={playerKey:'ncaab:espn:1',asOf:'2025-11-07',opponent:'2',line:12,customMinutes:25};
test('search is historical and same-name identities are separate',()=>{
 const q=w.search({query:'Same Name',asOf:input.asOf});assert.equal(q.totalMatches,2);assert.deepEqual(q.players.map(p=>p.playerKey),['ncaab:espn:1','ncaab:espn:2']);assert.equal(q.players[0].historicalAppearances,6);assert.equal(q.players[0].verifiedCurrentRoster,false);assert.equal(w.search({query:'ncaab:espn:1',asOf:'2025-11-01'}).totalMatches,0);
 assert.equal(w.search({query:'',asOf:input.asOf}).reason,'INVALID_SEARCH');
});
test('all 11 stats, individual and combined research agree',()=>{
 for(const stat of Object.keys(NBA_STATS)){const base={...input,stat},q=w.run(base);assert.equal(q.projection_enabled,false);assert.equal(q.marketLineVerified,false);for(const [method,label] of Object.entries(METHODS)){const one=w.run({...base,method});assert.deepEqual(one.detail,q.report[method]);assert.deepEqual(one.references,q.report.references.filter(r=>r.method===label));assert.equal(one.projection_enabled,false);}}
});
test('invalid input and sparse research are explicit; no fallback to samples',()=>{
 assert.equal(w.run({...input,stat:'Unknown'}).reason,'INVALID_INPUT');assert.equal(w.run({...input,method:'predict'}).reason,'INVALID_METHOD');assert.equal(w.run({...input,stat:'Points',playerKey:'ncaab:espn:999'}).reason,'PLAYER_HISTORY_UNAVAILABLE');
 const q=w.run({...input,stat:'Points',asOf:'2025-11-03',opponent:null});assert.equal(q.report.deepDive.currentTeam.average,null);assert.equal(q.report.scenarios.range,null);assert.equal(q.report.traitMatch.peerSample.average,null);assert.equal(q.overProbability,null);
 assert.equal(createWorkspace({rows:[...rows,rows[0]]}).search({query:'Player',asOf:input.asOf}).reason,'DUPLICATE_APPEARANCE');
});
