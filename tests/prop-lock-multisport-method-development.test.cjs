'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replay,evaluate}=require('../scripts/prop-lock-multisport-method-development.cjs');
function rows(){
 return Array.from({length:45},(_,i)=>Array.from({length:8},(_,p)=>({playerKey:'p'+p,team:'t'+p,opponent:'opp',role:'PLAYED',stat:'points',period:i,game:i+'-'+p,value:10+(i%3),volume:30,unit:'minutes'}))).flat();
}
test('all stages use only prior date; actual and workload on target day cannot move prediction',()=>{
 const input=rows(),a=replay(input,'NHL'),target=a.cases.at(-1);
 const b=replay(input.map(r=>r.period===target.period?{...r,value:999,volume:999}:r),'NHL').cases.at(-1);
 for(const k of ['baseline','deep','scenario','trait','traitEligible','peerCases','priorThrough'])assert.equal(b[k],target[k]);
 assert(target.priorThrough<target.period);assert(target.traitEligible);
});
test('team changes and gaps reset history',()=>{
 const a=rows(),last=a.at(-1);last.team='new';assert(!replay(a,'NHL').cases.find(r=>r.playerKey===last.playerKey&&r.period===last.period));
});
test('unknown workload withholds scenario and trait',()=>{
 const a=replay(rows().map(r=>({...r,volume:null})),'NHL').cases;assert(a.length);assert(a.every(r=>!r.scenarioEligible&&!r.traitEligible&&r.deep===r.scenario&&r.scenario===r.trait));
});
test('small samples never pass; empty scopes stay visible',()=>{
 const results=evaluate(replay(rows(),'NHL').cases,[{role:'PLAYED',stat:'points'},{role:'EMPTY',stat:'other'}]);assert.equal(results.length,2);assert(results.every(r=>r.stages.every(s=>s.status==='INSUFFICIENT_PAIRED_EVIDENCE')));
});
