'use strict';
const assert=require('node:assert/strict');
const {adaptiveWeighting}=require('./nhl-trait-adaptive-weighting.cjs');
const rows=Array.from({length:15},(_,i)=>({playerKey:'nhl:'+(i%5+1),gameId:String(Math.floor(i/3)+1),date:i<5?'2025-08-01':'2025-10-31',value:i<5?2:5,baseline:3,distance:i<5?1:0,priorGames:i<5?5:10,evidenceLevel:i<5?'PARTIAL_PROFILE':'ALL_SELECTED_METRICS'}));
const opts={asOf:'2025-11-01',line:3.5};
const x=adaptiveWeighting({matches:rows},opts);
assert.equal(x.status,'EXPLORATORY_WEIGHTING_COMPARISON');
assert.equal(x.methods.equal.mean,4);
assert.equal(x.methods.equal.meanBaseline,3);
assert.equal(x.methods.equal.effectiveAppearances,15);
assert.ok(x.methods.similarity.mean>4);
assert.ok(x.methods.recency.mean>4);
assert.ok(x.methods.combined.mean>x.methods.similarity.mean);
for(const m of Object.values(x.methods)){
 assert.ok(m.effectiveAppearances<=15+1e-9);
 assert.ok(m.effectivePlayers<=5+1e-9);
 assert.ok(m.effectiveGames<=5+1e-9);
 if(m.mean!==null){assert.ok(m.mean>=2&&m.mean<=5);assert.ok(Math.abs(m.lineComparison.above+m.lineComparison.below+m.lineComparison.push-1)<1e-9);}
}
assert.equal(x.productionEnabled,false);
assert.equal(x.validatedWeights,false);
assert.equal(x.adjustment,null);
assert.equal(adaptiveWeighting({matches:rows.slice(0,14)},opts).methods,null);
assert.equal(adaptiveWeighting({matches:[...rows,rows[0]]},opts).status,'INVALID_MATCHUP_EVIDENCE');
assert.equal(adaptiveWeighting({matches:rows.map(r=>({...r,date:opts.asOf}))},opts).status,'INVALID_MATCHUP_EVIDENCE');
const concentrated=rows.map((r,i)=>({...r,date:i===0?'2025-10-31':'2020-01-01'}));
assert.equal(adaptiveWeighting({matches:concentrated},opts).methods.recency.status,'CONCENTRATED_WEIGHT');
assert.equal(adaptiveWeighting({matches:concentrated},opts).methods.recency.mean,null);
assert.deepEqual(JSON.parse(JSON.stringify(x)),x);
console.log('NHL_TRAIT_ADAPTIVE_WEIGHTING_PASS');
