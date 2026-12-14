'use strict';
const assert=require('node:assert/strict');
const {environmentalTraits}=require('./nhl-trait-environment.cjs');
const rows=[];
for(let i=0;i<14;i++)for(let p=1;p<=6;p++)rows.push({playerKey:'nhl:'+p,gameId:String(i+1),role:'SKATER',position:'C',goalieRole:null,team:'1',opp:'2',date:new Date(Date.UTC(2025,10,1+i)).toISOString().slice(0,10),venueSide:i<6?'home':i<12?'away':null,seconds:1200,stats:{shots:i<6?6:i<12?2:100}});
const own=rows.filter(r=>r.playerKey==='nhl:1');
const opts={role:'SKATER',stat:'shots',line:3.5,asOf:'2025-11-16',playerKey:'nhl:1',position:'C',opponent:'2',requestedVenue:'home'};
const q=environmentalTraits(own,rows,opts);
assert.equal(q.status,'EXPLORATORY_ENVIRONMENTAL_TRAITS');
for(const scope of [q.player,q.ownTeam,q.opponent]){
 const h=scope.traits.find(t=>t.axis==='venue_side'&&t.level==='home');
 assert.equal(h.matched.production.mean,6);assert.equal(h.other.production.mean,2);
 assert.equal(h.delta,4);assert.equal(h.per60Delta,12);assert.equal(h.direction,'HIGHER');
 assert.equal(h.appliesToRequestedVenue,true);assert.ok(h.unknownAppearances>0);
 assert.equal(h.matched.appearances+h.other.appearances+h.unknownAppearances,scope.appearances);
 assert.equal(scope.traits.find(t=>t.axis==='host_club_proxy'&&t.level==='2').delta,-4);
}
assert.equal(q.player.traits.find(t=>t.level==='consecutive_day').unknownAppearances,1);
assert.equal(q.player.traits.find(t=>t.level==='consecutive_day').delta,null);
assert.equal(q.productionEnabled,false);assert.equal(q.validatedPatterns,false);
assert.ok(q.missing.includes('VERIFIED_TEAM_REST'));
assert.deepEqual(environmentalTraits([...own].reverse(),[...rows].reverse(),opts),q);
assert.equal(environmentalTraits(own,[...rows,rows[0]],opts).status,'HISTORY_CONFLICT');
assert.equal(environmentalTraits(own,rows,{...opts,requestedVenue:'unknown'}).status,'INVALID_INPUT');
assert.deepEqual(environmentalTraits(own,[...rows,{...rows[0],gameId:'999',date:opts.asOf}],opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_TRAIT_ENVIRONMENT_PASS');
