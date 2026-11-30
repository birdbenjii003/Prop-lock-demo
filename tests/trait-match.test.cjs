'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync('scripts/trait-match.js','utf8'),ctx);
const player=(id,value,opp='GB')=>({source:'imported',sport:'NFL',playerKey:'id:00-'+String(id).padStart(7,'0'),stat:'Rushing Yards',position:'RB',records:Array.from({length:6},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:i<3?opp:'DET',value}))});
const p=player(1,60),others=[player(2,30),player(3,40),player(4,50)];
const evidence=(profiles=[p,...others],line=50)=>ctx.traitMatchEvidence(p,profiles,'GB',line);
test('matched defensive and reference cohorts exclude selected player',()=>{
 const e=evidence();assert.equal(e.status,'DESCRIPTIVE_MATCHUP');assert.equal(e.player.n,6);assert.equal(e.opponent.n,9);assert.equal(e.reference.n,9);assert.equal(e.headToHead.n,3);assert.equal(e.opponent.average,40);assert.equal(e.opponent.below,6);assert.equal(e.opponent.equal,3);assert.equal(e.opponent.above,0);assert.equal(e.conflict,true);assert.equal(e.projection_enabled,false);
});
test('line changes recompute counts and conflict',()=>{const e=evidence(undefined,20);assert.equal(e.opponent.above,9);assert.equal(e.conflict,false);});
test('small cohorts fail closed',()=>{assert.equal(evidence([p,others[0]]).status,'INSUFFICIENT_EVIDENCE');});
test('duplicate observations excluded',()=>{assert.equal(evidence([p,...others,others[0]]).opponent.n,6);});
test('demo and other roles excluded',()=>{assert.equal(evidence([p,...others,{...player(5,100),source:'demo'},{...player(6,100),position:'QB'}]).opponent.n,9);});
test('invalid identities and lines rejected',()=>{assert.equal(ctx.traitMatchEvidence({...p,playerKey:'name:test'},others,'GB',50).player,null);assert.equal(evidence(undefined,NaN).player,null);});
test('report states limits and conflicts',()=>{const html=ctx.traitMatchHtml(evidence(),50,String);assert.match(html,/Conflict:/);assert.match(html,/not future probabilities/);assert.match(html,/6 below \/ 3 equal/);});
