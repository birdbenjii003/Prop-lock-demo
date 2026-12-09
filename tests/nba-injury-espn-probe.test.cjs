'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaEspnInjuryProbe}=require('../scripts/nba-injury-espn-probe');
const now=Date.parse('2026-12-08T12:00:00Z');
test('counts explicit IDs, missing IDs, duplicate rows and source-date freshness independently',async()=>{
 let requests=0;
 const raw={injuries:[{id:'1',injuries:[{athlete:{id:'123'},status:'Out',date:'2026-12-08T11:30:00Z'},{athlete:{id:'123'},status:'Questionable',date:'2026-12-01T00:00:00Z'},{athlete:{displayName:'Unknown ID'},status:'Out'},{athlete:{id:'456'},status:'Day-To-Day',date:'invalid'}]},{id:'2',injuries:[]}]};
 const x=await nbaEspnInjuryProbe({clock:()=>now,fetcher:async(url,opts)=>{requests++;assert.equal(url,'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries');assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');return new Response(JSON.stringify(raw),{headers:{'access-control-allow-origin':'*'}});}});
 assert.equal(requests,1);assert.equal(x.groups,2);assert.equal(x.emptyGroups,1);assert.equal(x.rows,4);assert.equal(x.identified,3);assert.equal(x.duplicateIds,1);assert.deepEqual(x.dates,{fresh:1,older:1,missing:1,invalid:1});assert.equal(x.gameSpecificVerified,false);assert.equal(x.publicationEnabled,false);assert.equal(x.projection_enabled,false);assert.equal(x.corsHeader,'*');
});
test('unexpected response shape, HTTP failure and oversized body rejected',async()=>{
 for(const [response,pattern] of [[new Response('{}'),/INJURY_GROUPS_MISSING/],[new Response('{"injuries":[{}]}'),/GROUP_ROWS_MISSING/],[new Response('',{status:429}),/HTTP_429/],[new Response('x'.repeat(2000001)),/BODY_LIMIT/]]){
  await assert.rejects(nbaEspnInjuryProbe({fetcher:async()=>response}),pattern);
 }
});
