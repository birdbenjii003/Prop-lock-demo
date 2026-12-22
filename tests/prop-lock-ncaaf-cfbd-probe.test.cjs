'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {inspect,probe}=require('../scripts/prop-lock-ncaaf-cfbd-probe.cjs');
test('rare associations are source evidence, not verified outcomes or participation',()=>{
 const row={gameId:123,statType:'Interception',athleteId:'9',playId:'10',team:'A',opponent:'B',stat:1};
 const a=inspect([row],123);assert.equal(a.rareStructuredIds,1);assert.equal(a.completeParticipationVerified,false);assert.equal(a.crossProviderIdentityVerified,false);assert.equal(a.verifiedOutcomesAdded,0);
 assert.throws(()=>inspect([row],124),/SCOPE/);
});
test('missing key does not fetch and valid request is bounded to one game',async()=>{
 let calls=0;const fetcher=async(url,opts)=>{calls++;assert.equal(url.hostname,'api.collegefootballdata.com');assert.equal(url.searchParams.get('gameId'),'123');assert.equal(opts.headers.Authorization,'Bearer fixture');return new Response('[]');};
 await assert.rejects(probe({gameId:'123',fetcher}),/SECRET/);assert.equal(calls,0);
 const a=await probe({key:'fixture',gameId:'123',fetcher});assert.equal(calls,1);assert.equal(a.rows,0);assert.equal(a.verifiedOutcomesAdded,0);
});
