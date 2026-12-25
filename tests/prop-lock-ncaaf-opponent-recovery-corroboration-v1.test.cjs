const assert=require('node:assert/strict'),{verifySide}=require('../scripts/prop-lock-ncaaf-opponent-recovery-corroboration-v1.cjs');
const side={status:'OPPONENT_BUDGET_EXHAUSTED',budget:1,teamOnly:0,rawSum:1},source={total:1,players:[{name:'Joe Smith',jersey:9,value:1}]},rows=[{gameId:'1',team:'2',playerId:'3',playerKey:'p3',stats:{'Fumbles Recovered':1}}],ids=[{id:'3',team:'2',names:new Set(['joesmith']),jerseys:new Set([9]),notPlayed:false}];
assert.equal(verifySide('2',source,1,rows,ids,side),'CORROBORATED_OPPONENT_BUDGET');
assert.equal(verifySide('2',source,0,rows,ids,side),'SOURCE_BUDGET_CONFLICT');
assert.equal(verifySide('2',source,1,rows,[{...ids[0],jerseys:new Set([8])}],side),'PLAYER_IDENTITY_UNVERIFIED');
assert.equal(verifySide('2',source,1,[...rows,{...rows[0],playerId:'4',playerKey:'p4'}],ids,side),'POSITIVE_SET_CONFLICT');
assert.equal(verifySide('2',{total:0,players:[]},0,[],[],{...side,budget:0,rawSum:0}),'CORROBORATED_OPPONENT_BUDGET');
