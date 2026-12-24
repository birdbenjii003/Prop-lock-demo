'use strict';
const assert=require('node:assert/strict'),{handler,defensiveRecoveries}=require('../scripts/prop-lock-ncaaf-turnover-final-gap-plan-v1.cjs');
const g={id:'1',date:'2025-11-01',home:'10',away:'20'},r={gameId:g.id,date:g.date,team:'10',playerKey:'ncaaf:espn:1',completed:true,stats:{Carries:1}},k=JSON.stringify([r.gameId,r.team,r.playerKey]);
assert(handler(r));assert(!handler({...r,stats:{'Total Tackles':1}}));
const p=new Set([k]),c={...r,defensiveRecoveries:1},totals={'10':{fumbles:1,lost:0},'20':{lost:1}};
assert.equal(defensiveRecoveries(g,totals,[c],p,[r]).length,1);
assert.equal(defensiveRecoveries(g,{'10':{lost:0},'20':{lost:2}},[c],p,[r]).length,0);
assert.equal(defensiveRecoveries(g,totals,[c],p,[{...r,stats:{'Fumbles Recovered':2}}]).length,0);
console.log('Final gap plan tests passed');
