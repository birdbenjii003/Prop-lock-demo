'use strict';
const assert=require('node:assert/strict'),{reconcile}=require('../scripts/prop-lock-ncaaf-recovery-target-totals-v1.cjs');
const s={gameId:'1',date:'2025-09-01',url:'https://example.edu/stats',method:'MANUAL_OFFICIAL_FULL_GAME_TEAM_FUMBLE_TOTALS',teams:{a:{score:21,fumbles:2,lost:1},b:{score:7,fumbles:0,lost:0}}},g={id:'1',date:s.date,home:'a',away:'b'},raw={header:{competitions:[{competitors:[{team:{id:'a'},score:'21'},{team:{id:'b'},score:'7'}]}]}},ts={teams:{a:{'Team fumbles lost':1},b:{'Team fumbles lost':0}}};
assert.deepEqual(reconcile(s,g,raw,ts),s.teams);
assert.throws(()=>reconcile({...s,date:'2025-09-02'},g,raw,ts),/SOURCE_IDENTITY/);
for(const x of [{score:20},{fumbles:0},{lost:0}])assert.throws(()=>reconcile({...s,teams:{...s.teams,a:{...s.teams.a,...x}}},g,raw,ts),/SOURCE_TOTAL_CONFLICT/);
console.log('Target totals reconciliation tests passed');
