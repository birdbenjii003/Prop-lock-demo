'use strict';
const assert=require('node:assert/strict');
const {gate}=require('./audit-nhl-expanded-calibration.cjs');
const games=Array.from({length:192},(_,i)=>({gameId:i+1}));
const x={requests:0,failures:[],completed:games.slice(0,191).map(g=>g.gameId),partial:[192],teamsCovered:32,withheld:[]};
assert.doesNotThrow(()=>gate(games,x));
for(const patch of [{partial:[]},{requests:1},{teamsCovered:31},{failures:[{}]},{partial:[1]},{withheld:[{reason:'INVALID_GOALIE_STATS'}]}])assert.throws(()=>gate(games,{...x,...patch}));
console.log('NHL_EXPANDED_CALIBRATION_GATE_PASS');
