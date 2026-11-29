'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {injuryResearchLookup}=require('./injury-research-lookup.js');
const expected={
 '2023':[82,'c3a8dcbd7727bab7f4ce17c71212823366d9b432c5968a3ab295f8a8f9438c90'],
 '2024':[0,'dc83ff016b084a3e8ef6ceddfb365551d631429cd05a8a2437ae45791fffd524'],
 '2025':[344,'81ae37f7d15eea8cf83b8bdb7833519ac6df720acbcfa39a2a08733c61eaa041']
};
const dir=process.argv[2];
assert.ok(dir);
const payloads=Object.entries(expected).map(([year,[count,hash]])=>{
 const bytes=fs.readFileSync(path.join(dir,'injury-'+year+'.json'));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),hash);
 const p=JSON.parse(bytes);
 assert.equal(p.season,year);assert.equal(p.comparisons.length,count);
 return p;
});
const ids=new Set(payloads.flatMap(p=>p.comparisons.map(r=>r.player_id)));
let count=0;
for(const id of ids){
 const result=injuryResearchLookup(payloads,id);
 assert.equal(result.status,'historical_research_available');
 assert.equal(result.projection_enabled,false);
 assert.ok(result.rows.every(r=>r.player_id===id));
 count+=result.rows.length;
}
assert.equal(count,426);
console.log(JSON.stringify({seasons:3,comparisons:count,unique_players:ids.size,projection_enabled:false}));
