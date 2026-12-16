'use strict';
const assert=require('node:assert/strict');
const {select,audit}=require('./nhl-scenario-end-to-end.cjs');
const rows=[];
for(const role of ['SKATER','GOALIE'])for(let p=1;p<=4;p++)for(let i=0;i<(p===4?3:12);i++){
 rows.push({playerKey:'nhl:'+(role==='GOALIE'?100+p:p),role,team:String(p===3?1:p),opp:'9',goalieRole:role==='GOALIE'?'STARTER':null,date:'2025-11-'+String(i+1).padStart(2,'0'),gameId:String(i+1)});
}
const selected=select(rows);
assert.equal(selected.length,6);
assert.deepEqual(select([...rows].reverse()),selected);
for(const role of ['SKATER','GOALIE']){
 const a=selected.filter(x=>x.target.role===role);
 assert.equal(a.filter(x=>x.depth>=10).length,2);
 assert.equal(new Set(a.filter(x=>x.depth>=10).map(x=>x.target.team)).size,2);
 assert.equal(a.filter(x=>x.depth<5).length,1);
}
assert.throws(()=>audit([]),/Deep cohort missing/);
console.log('NHL_SCENARIO_END_TO_END_SELECTION_PASS');
