'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {selection,diagnose,run}=require('../scripts/prop-lock-ncaaf-cfbd-multigame.cjs');
const g=(id,date,home,away)=>({id,date,home,away,status:'FINAL'});
const a=games=>({games,rows:games.map(g=>({gameId:g.id,stats:{Fumbles:1,'Defensive Interceptions':1}}))});
test('four diverse games, original included; no blind retry sampling',()=>{
 const p=a([g('1','2024-09-01','1','2'),g('2','2024-11-01','3','4')]),c=a([g('401752815','2025-09-01','5','6'),g('3','2025-11-01','7','8')]);
 assert.deepEqual(selection(p,c).map(x=>x.game.id),['401752815','1','2','3']);assert.throws(()=>selection(p,a([])),/UNAVAILABLE/);
});
test('diagnostic identifies absent ID and same-name alternative without accepting it',()=>{
 const identity={home:'1',away:'2',homeLabel:'A',awayLabel:'B'},normalized=[{playerId:'9',name:'John Doe',team:'1',opponent:'2'}];
 const raw={drives:{previous:[{plays:[{id:'11',period:{number:2},clock:{displayValue:'5:01'}}]}]}};
 const base={athleteId:'9',athleteName:'John Doe',team:'A',opponent:'B',playId:'11',period:2,clock:{minutes:5,seconds:1},statType:'Fumble',stat:1};
 const d=diagnose([base,{...base,athleteId:'8'}],identity,normalized,raw);
 assert.equal(d.exactAllPlayerPlay,1);assert.equal(d.rareMismatchReasons.PLAYER_ID_ABSENT_FROM_NORMALIZED_BOX,1);assert.equal(d.rareNameCandidatesDifferentId,1);assert.equal(d.explicitParticipationVerified,false);
});
test('missing secret stops before provider requests',async()=>{await assert.rejects(run({fetcher:()=>{throw Error('FETCH_FORBIDDEN');}}),/SECRET/);});
