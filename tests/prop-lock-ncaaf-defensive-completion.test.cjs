'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {positive,eligibleGames,targets}=require('../scripts/prop-lock-ncaaf-defensive-completion.cjs');
const row=(i,extra={})=>({gameId:String(i),date:'2024-09-0'+i,team:'99',playerKey:'p',completed:true,categories:['defensive'],stats:{'Total Tackles':1},...extra});
test('a positive defensive action is not a participation or grading claim',()=>{assert.equal(positive(row(1)),true);assert.equal(positive(row(1,{stats:{'Total Tackles':0}})),false);assert.equal(positive(row(1,{categories:[]})),false);});
test('five strictly prior dates required',()=>{assert.deepEqual([...eligibleGames([1,2,3,4,5,6].map(i=>row(i)))],['6']);assert.throws(()=>eligibleGames([row(1),row(1)]));});
test('planner does not mutate observed rows or treat unknown players as eligible',()=>{const rows=[1,2,3,4,5].map(i=>row(i)),prior=JSON.stringify(rows),a={rows:[row(6),row(7,{playerKey:'unknown'})],games:[{id:'6',date:'2024-09-06',home:'99',away:'8'},{id:'7',date:'2024-09-07',home:'99',away:'8'}]};const p=targets(a,rows,new Set());assert.equal(p[0].potentialAdditionalEligibleGames,1);assert.equal(p[0].sourceGames,1);assert.equal(JSON.stringify(rows),prior);});
