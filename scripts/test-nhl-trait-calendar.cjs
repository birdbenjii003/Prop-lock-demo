'use strict';
const assert=require('node:assert/strict');
const {calendarTraits}=require('./nhl-trait-calendar.cjs');
const rows=[];
for(let i=0;i<28;i++){
 const date=new Date(Date.UTC(2025,10,1+i)).toISOString().slice(0,10),weekend=[0,6].includes(new Date(date).getUTCDay());
 for(let p=1;p<=6;p++)rows.push({playerKey:'nhl:'+p,gameId:String(i+1),role:'SKATER',position:'C',goalieRole:null,team:'1',opp:'2',date,stats:{shots:weekend?6:2}});
}
const own=rows.filter(r=>r.playerKey==='nhl:1');
const opts={role:'SKATER',stat:'shots',line:3.5,asOf:'2025-11-29',gameDate:'2025-11-29',playerKey:'nhl:1',position:'C',opponent:'2'};
const q=calendarTraits(own,rows,opts);
assert.equal(q.status,'EXPLORATORY_CALENDAR_TRAITS');
for(const scope of [q.player,q.ownTeam,q.opponent]){
 const w=scope.traits.find(t=>t.axis==='weekend'&&t.level==='weekend');
 assert.equal(w.matched.production.mean,6);assert.equal(w.other.production.mean,2);
 assert.equal(w.delta,4);assert.equal(w.percentDifference,200);assert.equal(w.direction,'HIGHER');assert.equal(w.appliesToRequestedDate,true);
 const weekday=scope.traits.find(t=>t.axis==='weekend'&&t.level==='weekday');
 assert.equal(weekday.delta,-4);assert.equal(weekday.direction,'LOWER');
 const christmas=scope.traits.find(t=>t.level==='Christmas Day');
 assert.equal(christmas.delta,null);assert.equal(christmas.direction,'UNCONFIRMED');
 assert.equal(w.matched.appearances+w.other.appearances,scope.appearances);
}
assert.equal(q.ownTeam.appearances,140);
assert.equal(q.player.appearances,28);
assert.equal(q.validatedPatterns,false);assert.equal(q.productionEnabled,false);
assert.ok(q.missing.includes('VERIFIED_LOCAL_START_TIME'));assert.ok(q.missing.includes('VERIFIED_PLAYER_BIRTH_DATE'));
assert.equal(calendarTraits(own,rows,{...opts,gameDate:null}).player.traits[0].appliesToRequestedDate,null);
assert.equal(calendarTraits(own,rows,{...opts,gameDate:'2025-02-30'}).status,'INVALID_INPUT');
assert.equal(calendarTraits(own,[...rows,rows[0]],opts).status,'HISTORY_CONFLICT');
assert.deepEqual(calendarTraits(own,[...rows,{...rows[0],date:'2025-11-29',gameId:'900',stats:{shots:100}}],opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_TRAIT_CALENDAR_PASS');
