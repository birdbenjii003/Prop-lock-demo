'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx=vm.createContext({});
for(const n of ['deep-dive-v2','scenarios-v2','scenarios-identity-bridge','trait-match','combined-research-context'])vm.runInContext(fs.readFileSync('scripts/'+n+'.js','utf8'),ctx);
const now=Date.parse('2026-11-30T12:00:00Z');
const player=(id,value,stat='Rushing Yards')=>({source:'imported',sport:'NFL',playerKey:'id:00-'+String(id).padStart(7,'0'),stat,position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:i<5?'GB':'DET',value}))});
const p=player(1,60),profiles=[p,player(1,12,'Carries'),player(2,30),player(3,40),player(4,50)];
const context={status:'TEAM_CONTEXT_CORROBORATED',identity:{status:'ID_CORROBORATED',team:'CHI',gsisId:'00-0000001',checkedAt:new Date(now-1000).toISOString()},game:{game:{eventId:'1',date:new Date(now+86400000).toISOString(),teams:[{abbreviation:'CHI'},{abbreviation:'GB'}]}}};
const run=(line=50,manual=null,c=context,profile=p)=>ctx.combinedResearchContext(profile,profiles,line,manual,c,null,now);
test('existing methods retain exact output for shared selection',()=>{
 const r=run();assert.equal(r.choice.team,'GB');assert.equal(r.contextAligned,true);
 assert.deepEqual(r.deep,ctx.deepDiveAlternatives(p,profiles,50));
 assert.deepEqual(r.scenarios,ctx.scenarioStudy(p,profiles,50,null));
 assert.deepEqual(r.trait,ctx.traitMatchEvidence(p,profiles,'GB',50));
});
test('manual comparison stays distinct from upcoming schedule',()=>{
 const r=run(50,'DET');assert.equal(r.choice.team,'DET');assert.equal(r.choice.upcoming,'GB');assert.equal(r.contextAligned,false);
 assert.deepEqual(r.deep,run().deep);assert.deepEqual(r.scenarios,run().scenarios);
});
test('stale and other-player context not attached',()=>{
 const stale={...context,identity:{...context.identity,checkedAt:new Date(now-900001).toISOString()}};
 assert.equal(run(50,null,stale).gameContext,null);
 const wrong=run(50,null,context,player(2,30));assert.equal(wrong.gameContext,null);assert.equal(wrong.choice.mode,'HISTORICAL_ONLY');
});
test('line changes propagate across all three methods',()=>{
 const a=run(50),b=run(70);
 assert.equal(a.deep.over,10);assert.equal(b.deep.over,0);assert.equal(b.trait.player.below,10);
 assert.notEqual(a.scenarios.scenarios[0].difference,b.scenarios.scenarios[0].difference);
});
test('unsupported profile and invalid line fail closed',()=>{
 assert.equal(run(NaN).status,'UNAVAILABLE');assert.equal(run(50,null,context,{...p,source:'demo'}).status,'UNAVAILABLE');
});
test('combined report explicitly withholds probability',()=>{
 const r=run();assert.equal(r.projection_enabled,false);assert.equal(r.overProbability,null);assert.equal(r.underProbability,null);
 assert.match(ctx.combinedContextHtml(r,String),/No combined probability/);
});

test('combined synthesis separates history and conditional assumptions',()=>{
 const r=run(),before=JSON.stringify(r),s=ctx.combinedResearchReport(r);
 assert.equal(s.status,'MIXED_OR_CONFLICTING_EVIDENCE');
 assert.ok(s.historical.some(x=>x.method==='Deep Dive'&&x.relation==='ABOVE'));
 assert.ok(s.historical.some(x=>x.method==='Trait Match'&&x.relation==='BELOW'));
 assert.ok(s.conditional.every(x=>x.method==='Scenarios'));
 assert.ok(s.conflicts.some(x=>x.includes('Historical references fall')));
 assert.equal(s.observedBand.low,60);assert.equal(s.observedBand.high,60);
 assert.ok(s.conditionalRange.low<s.conditionalRange.high);
 assert.equal(s.projection_enabled,false);assert.equal(JSON.stringify(r),before);
});
test('manual or unverified opponent excluded from upcoming matchup synthesis',()=>{
 for(const r of [run(50,'DET'),run(50,null,null)]){
 const s=ctx.combinedResearchReport(r);
 assert.ok(s.historical.every(x=>x.method!=='Trait Match'));
 assert.ok(s.gaps.some(x=>x.includes('not established as the upcoming matchup')));
 }
});
test('equal historical references and missing evidence remain explicit',()=>{
 const s=ctx.combinedResearchReport(run(60));
 assert.ok(s.historical.some(x=>x.method==='Deep Dive'&&x.relation==='EQUAL'));
 const sparse=ctx.combinedResearchReport(run(50,null,context,{...p,records:[]}));
 assert.equal(sparse.status,'INSUFFICIENT_HISTORICAL_EVIDENCE');
 assert.equal(sparse.historical.length,0);assert.equal(sparse.conditionalRange,null);
 assert.equal(ctx.combinedResearchReport(run(NaN)).status,'UNAVAILABLE');
});
test('rendered synthesis separates ranges and rejects predictive interpretation',()=>{
 const html=ctx.combinedContextHtml(run(),String);
 assert.match(html,/Combined three-step evidence report/);
 assert.match(html,/Observed historical range/);
 assert.match(html,/Conditional performance range/);
 assert.match(html,/not independent votes/);
 assert.match(html,/No combined probability/);
});
