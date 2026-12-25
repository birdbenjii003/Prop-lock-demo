const assert=require('node:assert/strict'),{overlay,buildPanel}=require('../scripts/prop-lock-ncaaf-frozen-panel-evidence-v1.cjs');
const r={gameId:'1',team:'2',playerKey:'p',date:'2025-09-01',stats:{'Carries':1,'Defensive Interceptions':1}},p={...r,stat:'Interception Yards',value:-2};
assert.deepEqual(overlay([r],[p])[0].stats,{'Carries':1,'Interception Yards':-2});assert.deepEqual(r.stats,{'Carries':1,'Defensive Interceptions':1});
assert.throws(()=>overlay([r],[{...p,stat:'Defensive Interceptions',value:0}]),/PROOF_ARCHIVE_CONFLICT/);
assert.throws(()=>overlay([r],[{...p,playerKey:'q'}]),/UNMATCHED_PROOF/);
assert.throws(()=>overlay([r],[p,{...p,value:0}]),/CONFLICTING_PROOFS/);
const g=Array.from({length:10},(_,i)=>String(i));assert.equal(buildPanel([{year:2024,teams:[{team:'2',gameIds:g},{team:'3',gameIds:g}]}]).selected.size,20);
