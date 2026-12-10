'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaTraitMatch:run}=require('../scripts/nba-trait-match');
const asOf='2026-12-01';
function profile(id,records){return {sport:'NBA',source:'historical',playerKey:'nba:'+id,name:'Fixture '+id,team:'ATL',stat:'Points',records};}
function row(id,i,value=20,opp='NYK',minutes=30){return {gameId:String(id*100+i),date:'2026-11-'+String(i+1).padStart(2,'0'),team:'ATL',opp,minutes,value};}
const selected=profile(1,Array.from({length:10},(_,i)=>row(1,i)));
const peers=Array.from({length:5},(_,j)=>profile(j+2,Array.from({length:8},(_,i)=>row(j+2,i,i<5?20:25,i<5?'NYK':'BOS'))));
test('matched historical peers and line conflict use prior appearances',()=>{const x=run(selected,22,{profiles:peers,opponent:'BOS',asOf});assert.equal(x.status,'DESCRIPTIVE_TRAIT_MATCH');assert.equal(x.peerSample.games,15);assert.equal(x.peerSample.players,5);assert.equal(x.peerSample.average,25);assert.equal(x.conflict,true);assert.equal(x.projection_enabled,false);assert.equal(x.automaticAdjustment,null);});
test('small samples do not produce an adjustment or a conflict claim',()=>{const x=run(selected,22,{profiles:peers.slice(0,2),opponent:'BOS',asOf});assert.equal(x.status,'INSUFFICIENT_PEER_SAMPLE');assert.equal(x.peerSample.meanDelta,null);assert.equal(x.conflict,false);});
test('future observations and selected player are excluded',()=>{const x=run(selected,22,{profiles:[selected,...peers],opponent:'BOS',asOf:'2026-11-06'});assert.equal(x.peerSample.games,0);assert.equal(x.status,'INSUFFICIENT_PEER_SAMPLE');});
test('invalid and duplicate peer histories fail closed',()=>{assert.equal(run(selected,22,{profiles:[peers[0],peers[0]],opponent:'BOS',asOf}).reason,'PEER_HISTORY_CONFLICT');assert.equal(run(selected,22,{profiles:peers,opponent:'XYZ',asOf}).reason,'INVALID_INPUT');});
test('dissimilar minutes and changed-team baseline excluded',()=>{const p=profile(9,Array.from({length:8},(_,i)=>row(9,i,20,i<5?'NYK':'BOS',10)));const x=run(selected,22,{profiles:[p],opponent:'BOS',asOf});assert.equal(x.peerSample.games,0);const q=profile(10,Array.from({length:6},(_,i)=>({...row(10,i,20,i<5?'NYK':'BOS'),team:i<5?'ATL':'POR'})));assert.equal(run(selected,22,{profiles:[q],opponent:'BOS',asOf}).peerSample.games,0);});

function withTraits(p,assists=4,threes=2){return [p,...[['Assists',assists],['Three Pointers Made',threes]].map(([stat,value])=>({...p,stat,records:p.records.map(g=>({...g,value}))}))];}
test('multi-trait filtering preserves sufficient comparable cohort and reports observed tendency',()=>{
 const all=[...withTraits(selected),...peers.flatMap(p=>withTraits(p))];
 const x=run(selected,22,{profiles:all,opponent:'BOS',asOf,multiTrait:true});
 assert.equal(x.status,'DESCRIPTIVE_TRAIT_MATCH');assert.equal(x.peerSample.games,15);assert.equal(x.tendency,'HIGHER_OBSERVED_PRODUCTION');assert.equal(x.conflict,true);assert.equal(x.automaticAdjustment,null);
});
test('dissimilar characteristics exclude otherwise workload-matched peers',()=>{
 const all=[...withTraits(selected),...peers.flatMap(p=>withTraits(p,15))];
 const x=run(selected,22,{profiles:all,opponent:'BOS',asOf,multiTrait:true});
 assert.equal(x.status,'INSUFFICIENT_PEER_SAMPLE');assert.equal(x.selection.traitMismatch,15);assert.equal(x.tendency,'INSUFFICIENT_SAMPLE');
 assert.equal(run(selected,22,{profiles:all,opponent:'BOS',asOf}).peerSample.games,15);
});
test('missing features do not silently fall back to weaker comparison',()=>{
 const x=run(selected,22,{profiles:[...withTraits(selected),...peers],opponent:'BOS',asOf,multiTrait:true});
 assert.equal(x.selection.featureUnavailable,15);assert.equal(x.peerSample.games,0);
 assert.equal(run(selected,22,{profiles:peers,opponent:'BOS',asOf,multiTrait:true}).status,'UNAVAILABLE');
});
test('target-game trait outcomes do not enter that game feature window',()=>{
 const p=peers[0],all=[...withTraits(selected),...withTraits(p).map(q=>q.stat==='Assists'?{...q,records:q.records.map((g,i)=>i===5?{...g,value:100}:g)}:q)];
 const x=run(selected,22,{profiles:all,opponent:'BOS',asOf,multiTrait:true});
 assert.equal(x.peerSample.games,1);assert.equal(x.selection.traitMismatch,2);
});
