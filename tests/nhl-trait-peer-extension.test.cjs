'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {run}=require('../scripts/nhl-research.cjs');
const {loadPeerArchive}=require('../scripts/nhl-trait-peer-archive.cjs');
const row=(i,p=1,prior=false)=>({sport:'NHL',playerKey:'nhl:'+p,playerId:p,name:'Fixture '+p,role:'SKATER',position:'C',goalieRole:null,gameId:String((prior?2024020000:2025020000)+i),date:(prior?'2024':'2025')+'-10-'+String(i+1).padStart(2,'0'),team:'10',opp:'8',venueSide:'home',seconds:1200,stats:{goals:0,assists:1,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}});
const opts={playerKey:'nhl:1',role:'SKATER',stat:'hits',line:1.5,asOf:'2025-11-01',opponent:'8'};
const a=Array.from({length:8},(_,i)=>row(i));
const prior=Array.from({length:5},(_,j)=>Array.from({length:10},(_,i)=>row(i,j+2,true))).flat();
const archive={status:'VERIFIED_PEER_ARCHIVE',source:'FIXTURE',season:2025,attribution:'Fixture',rows:prior};
test('expanded peers supply a distinct historical reference without altering target history or scenarios',()=>{
 const old=run(a,opts),x=run(a,opts,archive);
 assert.deepEqual(x.deepDive,old.deepDive);assert.deepEqual(x.scenarios,old.scenarios);
 assert.equal(x.traitMatch.nativeStatus,'INSUFFICIENT_PEER_SAMPLE');
 assert.equal(x.traitMatch.status,'DESCRIPTIVE_EXPANDED_PEER_MATCH');
 assert.equal(x.traitMatch.expandedPeerHistory.sample.appearances,25);
 assert.equal(x.references.filter(r=>r.label.includes('Prior-season expanded')).length,1);
 assert.equal(x.projection_enabled,false);assert.equal(x.overProbability,null);assert.equal(x.adjustedRange,null);
});
test('missing or conflicting archive cannot manufacture an expanded reference',()=>{
 const absent=run(a,opts,loadPeerArchive('/nonexistent/nhl-prior.json'));
 assert.equal(absent.traitMatch.expandedPeerHistory.status,'UNAVAILABLE');
 const x=run(a,opts,{...archive,rows:[...prior,prior[0]]});
 assert.equal(x.traitMatch.expandedPeerHistory.reason,'PRIOR_PEER_IDENTITY_CONFLICT');
 assert.ok(x.references.every(r=>!r.label.includes('Prior-season expanded')));
});
test('source cannot contribute selected player history or future rows',()=>{
 const x=run(a,opts,{...archive,rows:[...prior,row(0,1,true),{...row(0,99,true),date:'2025-11-01'}]});
 assert.equal(x.deepDive.all.games,8);assert.equal(x.traitMatch.expandedPeerHistory.priorPeerRows,50);
});
