const assert=require('node:assert/strict'),{panel}=require('../scripts/prop-lock-ncaaf-interception-identity-panel-v1.cjs');
const a=Array.from({length:10},(_,i)=>({id:String(i),date:'2025-09-'+String(i+1).padStart(2,'0'),home:'1',away:'2',score:i,stats:{interceptions:i}}));const p=panel(a,2025,2);
assert.equal(p.eligibleTeams,2);assert.equal(p.gameIds.length,10);assert.deepEqual(p,panel(a.slice().reverse().map(g=>({...g,score:100,stats:{interceptions:99}})),2025,2));
assert.equal(panel(a.slice(0,9),2025,2).eligibleTeams,0);
