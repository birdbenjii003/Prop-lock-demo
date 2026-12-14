'use strict';
const assert=require('node:assert/strict');
const {lifecycle}=require('./nhl-trait-lifecycle.cjs');
const make=(early,late)=>Array.from({length:56},(_,i)=>({playerKey:'nhl:1',gameId:String(i+1),role:'SKATER',position:'C',goalieRole:null,team:'1',opp:'2',date:new Date(Date.UTC(2025,8,1+i)).toISOString().slice(0,10),venueSide:i%2===0?'home':'away',stats:{shots:i%2===0?(i<28?early:late):4}}));
const opts={role:'SKATER',stat:'shots',asOf:'2025-11-01',playerKey:'nhl:1',position:'C',opponent:'2'};
const find=q=>q.player.traits.find(t=>t.id==='venue_side:home');
for(const [early,late,expected] of [[4,6,'EMERGING'],[6,4,'NO_LONGER_OBSERVED'],[6,2,'REVERSING'],[5,8,'STRENGTHENING'],[8,5,'WEAKENING'],[6,6,'PERSISTENT'],[4,4,'NO_MATERIAL_PATTERN']]){
 const own=make(early,late),q=lifecycle(own,own,opts),t=find(q);
 assert.equal(t.classification,expected);assert.equal(t.earlier.delta,early-4);assert.equal(t.later.delta,late-4);assert.equal(t.change,late-early);
 assert.equal(q.productionEnabled,false);assert.equal(q.validatedPatterns,false);
 assert.equal(q.player.earlierDates,28);assert.equal(q.player.laterDates,28);
 assert.deepEqual(lifecycle([...own].reverse(),[...own].reverse(),opts),q);
 assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
}
const own=make(6,8);
assert.equal(find(lifecycle(own.slice(0,8),own.slice(0,8),opts)).classification,'UNCONFIRMED');
assert.equal(find(lifecycle(own.map(r=>({...r,venueSide:null})),own,opts)).earlier.unknownAppearances,28);
assert.equal(lifecycle(own,[...own,own[0]],opts).status,'HISTORY_CONFLICT');
assert.equal(lifecycle(own,own,{...opts,asOf:'2025-02-30'}).status,'INVALID_INPUT');
const peers=Array.from({length:5},(_,i)=>own.map(r=>({...r,playerKey:'nhl:'+(i+2)}))).flat();
const q=lifecycle(own,[...own,...peers],opts);
for(const scope of [q.ownTeam,q.opponent]){const t=scope.traits.find(r=>r.id==='venue_side:home');assert.equal(t.classification,'STRENGTHENING');assert.equal(t.earlier.matched.players,5);}
assert.deepEqual(lifecycle(own,[...own,...peers,{...own[0],date:opts.asOf,gameId:'999'}],opts),q);
console.log('NHL_TRAIT_LIFECYCLE_PASS');
