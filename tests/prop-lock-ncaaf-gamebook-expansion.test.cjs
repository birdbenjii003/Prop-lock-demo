'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{histories,candidates}=require('../scripts/prop-lock-ncaaf-gamebook-expansion.cjs');
test('count distinct dates not duplicate observations or cross-team histories',()=>{const rows=Array.from({length:6},(_,i)=>({team:'1',playerKey:'2',date:'2025-09-0'+(i+1)}));assert.deepEqual(histories([...rows,...rows,{...rows[0],team:'3'}]),{playerTeamHistories:2,atLeastSixDates:1,fivePriorCandidateCases:1});});
test('conflicting field prevents all candidate promotion',()=>assert.deepEqual(candidates(null,null,null,null,{stats:{a:{existingConflict:1}}}),[]));
