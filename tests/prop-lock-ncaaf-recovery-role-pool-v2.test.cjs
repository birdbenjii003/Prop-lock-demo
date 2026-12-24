'use strict';const assert=require('node:assert/strict'),{observedRole,roles,pooled,recentGames,ready}=require('../scripts/prop-lock-ncaaf-recovery-role-pool-v2.cjs');
const row=(id,date,stats,team='1')=>({gameId:id,date,playerKey:'ncaaf:espn:1',team,completed:true,categories:['rushing','defensive'],stats});
const a=[row('1','2025-09-01',{Carries:1}),row('2','2025-09-08',{Carries:1}),row('3','2025-09-15',{Carries:1}),row('4','2025-09-22',{'Total Tackles':1})];const k=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
assert.equal(observedRole(a[3]),'DEFENDER');assert.equal(roles(a).get(k(a[3])).role,'BALL_HANDLER');assert(!roles(a).has(k(a[2])));assert(!roles([...a.slice(0,3),row('4','2025-09-22',{Carries:1},'2')]).has(k(row('4','2025-09-22',{Carries:1},'2'))));
assert.equal(pooled(a,[{...a[3],value:0}],0,'HOLDOUT').cases.length,0);console.log('Recovery role pool tests passed');

const large=Array.from({length:25},(_,g)=>Array.from({length:30},(_,i)=>({gameId:String(g),playerKey:String(i)}))).flat();
assert.equal(recentGames(large).length,600);assert.equal(new Set(recentGames(large).map(r=>r.gameId)).size,20);assert(ready(recentGames(large)));assert(!ready(large.slice(-200)));assert(!ready(Array.from({length:300},(_,i)=>({gameId:'1',playerKey:String(i)}))));
