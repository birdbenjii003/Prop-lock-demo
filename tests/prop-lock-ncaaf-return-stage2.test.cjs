'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {playAudit,currentCandidates,collectSafe}=require('../scripts/prop-lock-ncaaf-return-stage2.cjs');
test('play discovery counts unique ids, never grades text or missing participants',()=>{
 const f={id:'1',text:'Fumble recovered',participants:[{athlete:{id:'9'}}]},i={id:'2',type:{text:'Interception'},participants:[{athlete:{id:'999'}}]};
 const result=playAudit({drives:{previous:[{plays:[f,i,f]}]},plays:[i,{id:'3',text:'pass complete'}]},new Set(['9']));
 assert.equal(result.plays,3);assert.equal(result.fumbleHints,1);assert.equal(result.interceptionHints,1);assert.equal(result.fumbleMatchedParticipant,1);assert.equal(result.interceptionMatchedParticipant,0);
 assert.deepEqual(result.participantSchemaKeys,['athlete']);
});
test('does not spend 2025 requests unless a matching 2024 family clears gate',()=>{
 const result=currentCandidates({},[],{results:[{stat:'Kick Returns',coverage:{calibrationReady:false,evaluationReady:false}}]});
 assert.equal(result.reason,'NO_PRIOR_RETURN_FAMILY_READY');assert.equal(result.additions.length,0);
});
test('offline mode cannot fetch or write',async()=>{
 const result=await collectSafe('nonexistent',[{}],false,{fetcher:()=>{throw Error('FETCH_FORBIDDEN');}});
 assert.deepEqual(result,{requests:0,completed:0});
});
