'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{eligible,planTargets}=require('../scripts/prop-lock-ncaaf-participant-target-plan-v1.cjs');
function r(i,team='1',date='2024-10-'+String(i).padStart(2,'0')){return {gameId:String(i),team,playerKey:'p',date,categories:['defensive'],stats:{'Total Tackles':1}};}
test('five strictly earlier same-team appearances and gap reset',()=>{const a=[1,2,3,4,5,6].map(i=>r(i));assert.deepEqual([...eligible(a,0)],['6']);assert.equal(eligible([...a.slice(0,5),r(6,'2')],0).size,0);assert.equal(eligible([...a.slice(0,5),r(6,'1','2024-12-01')],0).size,0);});
test('planner adds hypothetical identity only and skips retained game',()=>{const rows=[1,2,3,4,5,6].map(i=>r(i)),archive={rows,games:rows.map(r=>({id:r.gameId,date:r.date,home:'1',away:'2'}))};const p=planTargets(archive,rows.slice(0,5),new Set(['1','2','3','4','5']),0,3);assert.equal(p.projectedEligibleGames,1);assert.equal(p.selected[0].gameId,'6');});
