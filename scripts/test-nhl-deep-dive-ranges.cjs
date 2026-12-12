'use strict';
const assert=require('node:assert/strict');
const {bounds,relation,scaleFor,compareRanges}=require('./nhl-deep-dive-ranges.cjs');
assert.deepEqual(bounds(1,2),{low:0,high:3});
assert.equal(relation({low:2,high:4},4),'TOUCHES_OR_CROSSES');
assert.equal(relation({low:2,high:4},1.5),'ENTIRELY_ABOVE');
assert.equal(relation({low:2,high:4},4.5),'ENTIRELY_BELOW');
assert.equal(scaleFor({sd:2,depth:5,conflict:true}),3.125);
assert.throws(()=>bounds(1,-1));
const rows=Array.from({length:40},(_,d)=>Array.from({length:10},(_,p)=>({date:new Date(Date.UTC(2025,0,d+1)).toISOString().slice(0,10),gameId:String(d*10+p),playerKey:'p'+p,estimate:3,actual:p%5,sd:1+p%2,depth:p%2?5:12,conflict:p%2===0,line:3.5}))).flat();
assert.equal(compareRanges(rows.slice(0,20)).methods,null);
const result=compareRanges(rows);
assert.equal(result.status,'EXPLORATORY_RANGE_COMPARISON');
assert.equal(result.productionEnabled,false);
assert.equal(result.independentValidation,false);
for(const m of Object.values(result.methods)){
 assert.equal(m.groups.all.n,160);
 assert.equal(m.groups.conflict.n+m.groups.noConflict.n,160);
 assert.equal(m.groups.limitedDepth.n+m.groups.deeperHistory.n,160);
 assert.equal(Object.values(m.lineRelations).reduce((s,v)=>s+v,0),160);
 assert.ok(m.groups.all.coverage>=.8);
}
assert.equal(result.methods.fixed.groups.all.coverage,require('./nhl-range-calibration.cjs').evaluate(rows).coverage);
console.log('NHL_DEEP_DIVE_RANGES_PASS');
