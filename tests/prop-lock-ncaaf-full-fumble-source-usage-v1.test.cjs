const assert=require('node:assert/strict'),{validateSource,usageCases,selectExact,recoveryScopeDifference}=require('../scripts/prop-lock-ncaaf-full-fumble-source-usage-v1.cjs'),m=require('../scripts/prop-lock-ncaaf-full-fumble-source-usage-v1.json');for(const s of m)validateSource(s);
assert.throws(()=>validateSource({...m[0],events:m[0].events.slice(1)}),/EVENT_VS_INDIVIDUAL_FUMBLE_CONFLICT/);
assert.throws(()=>validateSource({...m[0],events:[...m[0].events,m[0].events[0]]}),/SOURCE_SCOPE/);
const p=Array.from({length:6},(_,i)=>({gameId:''+i,date:new Date(Date.UTC(2025,8,1+i*7)).toISOString().slice(0,10),team:'1',playerKey:'p',stat:'Fumbles',value:i===0?1:0}));const u=p.map(x=>({...x,volume:10}));assert.equal(usageCases(p,u).length,1);assert.equal(usageCases(p,u.slice(1)).length,0);assert.equal(usageCases(p,u)[0].priorThrough,p[4].date);

assert.equal(selectExact(m[0],[{id:'1',date:m[0].date,home:'158',away:'2294'},{id:'2',date:'2024-11-30',home:'158',away:'2294'}]).length,1);
assert.equal(selectExact(m[0],[{id:'3',date:m[0].date,home:'158',away:'99'}]).length,0);

assert.equal(recoveryScopeDifference('Fumbles Recovered',0,2,2,0),true);
assert.equal(recoveryScopeDifference('Fumbles Recovered',1,3,2,1),true);
assert.equal(recoveryScopeDifference('Fumbles Recovered',1,2,2,0),false);
assert.equal(recoveryScopeDifference('Fumbles Lost',0,2,2,0),false);
assert.equal(usageCases(p.map(x=>({...x,fieldCoverage:'POSITIVE_ONLY'})),u).length,0);
