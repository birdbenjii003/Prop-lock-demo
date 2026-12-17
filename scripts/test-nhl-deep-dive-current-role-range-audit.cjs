'use strict';
const assert=require('node:assert/strict');
const {audit,buildCases}=require('./nhl-deep-dive-current-role-range-audit.cjs');
const {fields}=require('./nhl-history-foundation.cjs');
const rows=[];
for(const [role,stats] of Object.entries(fields))for(let d=0;d<55;d++)for(let p=0;p<12;p++){
 rows.push({role,playerKey:role+':'+p,team:String(p+1),opp:String((p+1)%12+1),position:role==='SKATER'?'C':'G',goalieRole:role==='GOALIE'?'STARTER':null,date:new Date(Date.UTC(2025,0,d+1)).toISOString().slice(0,10),gameId:String(d*12+p),seconds:role==='GOALIE'?3600:1000+d%5*30,stats:Object.fromEntries(stats.map((s,k)=>[s,(p+d+k)%7])),venueSide:d%2?'home':'away'});
}
const q=audit(rows);
assert.equal(q.status,'EXPLORATORY_CURRENT_ROLE_RANGE_AUDIT');assert.equal(q.selectedMethod,null);assert.equal(q.predictiveRange,null);
assert.equal(Object.keys(q.results).length,11);
for(const r of Object.values(q.results)){assert.equal(r.eligible,600);assert.equal(r.withheld,60);assert.equal(r.status,'EXPLORATORY_RANGE_COMPARISON');assert.ok(r.diagnostics);for(const m of Object.values(r.diagnostics))assert.equal(m.below+m.above+m.hits,r.holdout.cases);}
const originals=buildCases(rows),latest=rows.filter(r=>r.date==='2025-02-24');
const changed=buildCases(rows.map(r=>latest.includes(r)?{...r,seconds:100,team:'changed',position:'D',goalieRole:null,stats:Object.fromEntries(Object.keys(r.stats).map(k=>[k,99]))}:r));
for(const key of Object.keys(originals.samples)){
 const strip=a=>a.map(({actual,...rest})=>rest);
 assert.deepEqual(strip(originals.samples[key]),strip(changed.samples[key]));
}
assert.ok(Object.values(audit(rows.slice(0,24)).results).every(r=>r.methods===null));
console.log('NHL_DEEP_DIVE_CURRENT_ROLE_RANGE_AUDIT_PASS');
