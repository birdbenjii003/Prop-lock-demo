'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{compare,diagnostics}=require('../scripts/nhl-trait-history-depth.cjs');
const row=(i,p=1)=>({playerId:p,playerKey:'nhl:'+p,gameId:String(2025020000+i),date:'2025-10-'+String(i+1).padStart(2,'0'),role:'SKATER',position:'C',goalieRole:null,team:'10',opp:'8',seconds:1200,stats:{goals:1,assists:0,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}});
test('exact comparison distinguishes identity, values and missing rows',()=>{
 const a=[row(0),row(1),row(2),row(3)],b=[a[0],{...a[1],team:'11'},{...a[2],seconds:1000}];
 const x=compare(b,a);assert.deepEqual([x.exact,x.identityConflicts,x.valueConflicts,x.missing],[1,1,1,1]);
 assert.throws(()=>compare([a[0],a[0]],a),/duplicate archive/);
});
test('historical matching does not use same-day or future rows',()=>{
 const own=Array.from({length:6},(_,i)=>row(i)),peers=Array.from({length:5},(_,j)=>Array.from({length:12},(_,i)=>row(i,j+2))).flat();
 const opts={role:'SKATER',goalieRole:null,stat:'hits',line:1.5,playerKey:'nhl:1',opponent:'8',asOf:'2025-10-11'};
 const a=diagnostics(own,[...own,...peers],opts),b=diagnostics(own,[...own,...peers].filter(r=>r.date<opts.asOf),opts);
 assert.deepEqual(a,b);assert.equal(a.strict.status,'OBSERVED');
});
