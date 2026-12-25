'use strict';const assert=require('node:assert/strict'),{validateSource,reconcile,planTeams}=require('../scripts/prop-lock-ncaaf-recovery-season-notes-v2.cjs'),manifest=require('../scripts/prop-lock-ncaaf-recovery-season-notes-v2.json');
assert.deepEqual(manifest.map(s=>validateSource(s).valid),[[true,true],[true,true],[true,true],[true,true]]);
assert.equal(manifest.reduce((n,s)=>n+s.games.length,0),49);
assert.deepEqual(manifest.flatMap(s=>s.followingCalendarYearDates??[]),['01-02']);
assert.deepEqual(planTeams({rows:[],games:[]},[],new Set()),{baselineIdentityDateGames:0,hypotheticalGames:0,chosen:[]});
const source={team:'a',year:2024},r=['09-01','Team B',20,10,0,0,1,1],g={date:'2024-09-01',home:'a',away:'b'},raw={header:{competitions:[{competitors:[{team:{id:'a'},score:'20'},{team:{id:'b',displayName:'Team B'},score:'10'}]}]}},ts={teams:{a:{'Team fumbles lost':0},b:{'Team fumbles lost':1}}};
assert.equal(reconcile(source,r,g,raw,ts).other,'b');assert.throws(()=>reconcile(source,[...r.slice(0,7),0],g,raw,ts),/LOSS_CONFLICT/);console.log('Season notes v2 tests passed');