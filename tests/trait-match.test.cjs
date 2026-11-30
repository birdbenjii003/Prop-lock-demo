'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});
vm.runInContext(fs.readFileSync('scripts/scenarios-identity-bridge.js','utf8'),ctx);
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

const now=Date.parse('2026-11-30T12:00:00Z');
const selected={...p,team:'CHI',opp:'DET'};
const context={status:'TEAM_CONTEXT_CORROBORATED',identity:{status:'ID_CORROBORATED',team:'CHI',gsisId:'00-0000001',checkedAt:new Date(now-1000).toISOString()},game:{game:{eventId:'1',date:new Date(now+86400000).toISOString(),teams:[{abbreviation:'CHI'},{abbreviation:'GB'}]}}};
test('automatic opponent comes from fresh matching schedule',()=>{
 assert.equal(ctx.traitUpcomingOpponent(selected,context,now),'GB');
 assert.equal(ctx.traitOpponentChoice(selected,['DET'],null,context,now).team,'GB');
});
test('manual comparison remains explicit',()=>{
 const choice=ctx.traitOpponentChoice(selected,['DET','GB'],'DET',context,now);
 assert.equal(choice.mode,'MANUAL');assert.equal(choice.team,'DET');assert.equal(choice.upcoming,'GB');
});
test('stale or wrong player context falls back to historical only',()=>{
 assert.equal(ctx.traitUpcomingOpponent(selected,context,now+900000),null);
 assert.equal(ctx.traitUpcomingOpponent({...selected,playerKey:'id:00-0000002'},context,now),null);
 assert.equal(ctx.traitOpponentChoice(selected,['DET'],null,null,now).mode,'HISTORICAL_ONLY');
});
test('past kickoff or malformed teams rejected',()=>{
 const game=context.game.game;
 assert.equal(ctx.traitUpcomingOpponent(selected,{...context,game:{game:{...game,date:new Date(now-1).toISOString()}}},now),null);
 assert.equal(ctx.traitUpcomingOpponent(selected,{...context,game:{game:{...game,teams:[{abbreviation:'GB'},{abbreviation:'DET'}]}}},now),null);
 assert.equal(ctx.traitUpcomingOpponent(selected,{...context,game:{game:{...game,teams:[{abbreviation:'CHI'},{abbreviation:'CHI'}]}}},now),null);
});

test('unified report distinguishes conflicting historical evidence',()=>{
 const e=evidence();const before=JSON.stringify(e);
 const r=ctx.traitMatchReport(e,50);
 assert.equal(r.status,'MIXED_HISTORICAL_EVIDENCE');
 assert.ok(r.support.some(x=>x.includes('Recent player')));
 assert.ok(r.resistance.some(x=>x.includes('Comparable players')));
 assert.equal(r.projection_enabled,false);
 assert.equal(JSON.stringify(e),before);
});
test('unified report withholds interpretation when evidence is sparse',()=>{
 const r=ctx.traitMatchReport(evidence([p,others[0]]),50);
 assert.equal(r.status,'INSUFFICIENT_EVIDENCE');
 assert.equal(r.support.length,0);assert.equal(r.resistance.length,0);
 assert.ok(r.gaps.length);
});
test('unified report separates equal references and missing head-to-head',()=>{
 const e=evidence();const r=ctx.traitMatchReport({...e,headToHead:null},40);
 assert.ok(r.neutral.some(x=>x.includes('Comparable players')));
 assert.ok(r.gaps.some(x=>x.includes('head-to-head')));
});
test('unified report retains descriptive limitations',()=>{
 const html=ctx.traitMatchHtml(evidence(),50,String);
 assert.match(html,/Unified Trait Match report/);
 assert.match(html,/Mixed historical evidence/);
 assert.match(html,/not independent votes/);
});
