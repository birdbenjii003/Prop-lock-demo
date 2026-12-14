'use strict';
const assert=require('node:assert/strict');
const {combinedTraits}=require('./nhl-trait-combined.cjs');
const rows=[];
for(let i=0;i<84;i++){
 const date=new Date(Date.UTC(2025,8,1+i)).toISOString().slice(0,10);
 const weekend=[0,6].includes(new Date(date).getUTCDay()),home=i%2===0;
 for(let p=1;p<=6;p++)rows.push({playerKey:'nhl:'+p,gameId:String(i+1),role:'SKATER',position:'C',goalieRole:null,team:'1',opp:'2',date,venueSide:home?'home':'away',stats:{shots:weekend&&home?9:weekend?2:home?4:3}});
}
const own=rows.filter(r=>r.playerKey==='nhl:1');
const opts={role:'SKATER',stat:'shots',line:5.5,asOf:'2025-12-01',gameDate:'2025-12-06',requestedVenue:'home',playerKey:'nhl:1',position:'C',opponent:'2'};
const q=combinedTraits(own,rows,opts);
assert.equal(q.status,'EXPLORATORY_COMBINED_TRAITS');
for(const scope of [q.player,q.ownTeam,q.opponent]){
 const t=scope.traits.find(r=>r.id==='weekend:weekend|venue_side:home');
 assert.equal(t.cells.both.production.mean,9);
 assert.equal(t.cells.firstOnly.production.mean,2);
 assert.equal(t.cells.secondOnly.production.mean,4);
 assert.equal(t.cells.neither.production.mean,3);
 assert.equal(t.interactionContrast,6);
 assert.equal(t.applies,true);
 assert.ok(t.delta>0);
 assert.equal(Object.values(t.cells).reduce((s,r)=>s+r.appearances,0)+t.unknownAppearances,scope.appearances);
 assert.equal(t.comparison.appearances,t.cells.firstOnly.appearances+t.cells.secondOnly.appearances+t.cells.neither.appearances);
}
assert.equal(q.productionEnabled,false);assert.equal(q.validatedPatterns,false);
const missing=rows.map(r=>({...r,venueSide:null}));
const m=combinedTraits(missing.filter(r=>r.playerKey==='nhl:1'),missing,opts).player.traits[0];
assert.equal(m.unknownAppearances,84);assert.equal(m.delta,null);assert.equal(m.interactionContrast,null);
assert.equal(combinedTraits(own,[...rows,rows[0]],opts).status,'HISTORY_CONFLICT');
assert.deepEqual(combinedTraits([...own].reverse(),[...rows].reverse(),opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_TRAIT_COMBINED_PASS');
