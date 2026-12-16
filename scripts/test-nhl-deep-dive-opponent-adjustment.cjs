'use strict';
const assert=require('node:assert/strict');
const {opponentAdjustment}=require('./nhl-deep-dive-opponent-adjustment.cjs');
function rows(id,peer=false){
 return Array.from({length:10},(_,i)=>({playerKey:'nhl:'+id,role:'SKATER',position:'C',team:'1',opp:peer&&i>=5?'2':'3',date:'2025-11-'+String(i+1).padStart(2,'0'),gameId:String(i+1),seconds:peer&&i>=5?1200:900,stats:{shots:peer&&i>=5?4:3}}));
}
const own=rows(1),peers=new Map(Array.from({length:5},(_,i)=>['nhl:'+(i+2),rows(i+2,true)]));
const opts={role:'SKATER',stat:'shots',opponent:'2',asOf:'2025-11-11'};
const q=opponentAdjustment(own,peers,opts);
assert.equal(q.status,'DESCRIPTIVE_OPPONENT_EVIDENCE');
assert.equal(q.direct.delta,null);
assert.equal(q.peer.players,5);
assert.equal(q.peer.appearances,25);
assert.equal(q.peer.games,5);
assert.ok(q.peer.delta.minutesDelta>0);
assert.ok(Math.abs(q.peer.delta.workloadContribution+q.peer.delta.rateContribution-q.peer.delta.productionDelta)<1e-10);
assert.equal(q.productionEnabled,false);
assert.equal(q.experimentalReference,null);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
assert.deepEqual(opponentAdjustment(own,peers,{...opts,asOf:'2025-11-06'}).peer.delta,null);
assert.equal(opponentAdjustment(own,new Map([...peers].slice(0,4)),opts).peer.delta,null);
assert.equal(opponentAdjustment(own.slice(0,4),peers,opts).status,'INSUFFICIENT_PLAYER_BASELINE');
assert.equal(opponentAdjustment(own,peers,{...opts,opponent:null}).status,'OPPONENT_UNAVAILABLE');
const direct=opponentAdjustment(rows(1,true),new Map(),opts);
assert.equal(direct.direct.appearances,5);
assert.equal(direct.direct.status,'OBSERVED_CONTRAST');
assert.equal(direct.peer.delta,null);
assert.equal(opponentAdjustment([],new Map(),{...opts,role:'GOALIE',stat:'saves'}).status,'GOALIE_ROLE_REQUIRED');
console.log('NHL_DEEP_DIVE_OPPONENT_ADJUSTMENT_PASS');
