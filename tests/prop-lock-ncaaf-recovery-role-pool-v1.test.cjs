'use strict';const assert=require('node:assert/strict'),{observedRole,roles,pooled}=require('../scripts/prop-lock-ncaaf-recovery-role-pool-v1.cjs');
const row=(id,date,stats,team='1')=>({gameId:id,date,playerKey:'ncaaf:espn:1',team,completed:true,categories:['rushing','defensive'],stats});
const a=[row('1','2025-09-01',{Carries:1}),row('2','2025-09-08',{Carries:1}),row('3','2025-09-15',{Carries:1}),row('4','2025-09-22',{'Total Tackles':1})];const k=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
assert.equal(observedRole(a[3]),'DEFENDER');assert.equal(roles(a).get(k(a[3])).role,'BALL_HANDLER');assert(!roles(a).has(k(a[2])));assert(!roles([...a.slice(0,3),row('4','2025-09-22',{Carries:1},'2')]).has(k(row('4','2025-09-22',{Carries:1},'2'))));
assert.equal(pooled(a,[{...a[3],value:0}],0,'HOLDOUT').cases.length,0);console.log('Recovery role pool tests passed');
