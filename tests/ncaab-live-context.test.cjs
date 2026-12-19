'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildSnapshot,context}=require('../scripts/ncaab-live-context.cjs');
const {createResearch}=require('../scripts/ncaab-research.cjs');
const asOf='2026-12-19',asOfTime='2026-12-19T15:00:00.000Z',start='2026-12-19T20:00:00.000Z';
const event={gameId:'100',start,home:'1',away:'2'},status={type:{state:'pre',name:'STATUS_SCHEDULED',completed:false}},c={id:'100',date:start,status,competitors:[{homeAway:'home',team:{id:'1'}},{homeAway:'away',team:{id:'2'}}]};
const roster=(team,player)=>({team:{id:team},season:{year:2027},timestamp:'2026-12-19T14:00:00Z',athletes:[{id:player,displayName:'Example',position:{abbreviation:'G'},status:{name:'Active'},injuries:[]}]});
function raw(){return new Map([['scoreboard:'+asOf,{raw:{events:[{id:'100',date:start,status,competitions:[c]}]},observedAt:asOfTime}],['summary:100',{raw:{header:{id:'100',competitions:[c]}},observedAt:asOfTime}],['roster:1',{raw:roster('1','12'),observedAt:asOfTime}],['roster:2',{raw:roster('2','13'),observedAt:asOfTime}]]);}
const input={playerKey:'ncaab:espn:12',team:'1',opponent:'2',gameId:'100',asOf,asOfTime};
test('exact event and season roster observed; active does not imply game availability',()=>{
 const s=buildSnapshot(event,raw(),asOfTime),q=context(s,input);
 assert.equal(q.status,'PREGAME_ROSTER_CONTEXT');assert.equal(q.rosterMembership,true);assert.equal(q.position,'G');assert.equal(q.providerStatus,'Active');assert.equal(q.listedInjuryEntries,0);assert.equal(q.availabilityVerified,false);assert.equal(q.injuries,null);assert.equal(q.confirmedLineup,false);assert.equal(q.adjustment,null);
});
test('stale or missing timestamps, wrong season and duplicate roster identity fail closed',()=>{
 for(const change of [{timestamp:'2026-12-17T14:00:00Z'},{timestamp:undefined},{season:{year:2026}},{team:{id:'3'}}]){
  const r=raw();Object.assign(r.get('roster:1').raw,change);assert.equal(context(buildSnapshot(event,r,asOfTime),input).rosterMembership,null);
 }
 const r=raw();r.get('roster:2').raw=roster('2','12');assert.equal(buildSnapshot(event,r,asOfTime),null);
});
test('historical cutoff, mismatched event and opponent, stale capture, tipoff rejected',()=>{
 const s=buildSnapshot(event,raw(),asOfTime);
 for(const changes of [{asOfTime:'2026-12-19T14:59:00.000Z'},{asOf:'2025-12-19'},{asOfTime:'2026-12-19T16:01:00.000Z'},{asOfTime:start},{gameId:'101'},{opponent:'3'},{team:'2'},{playerKey:'ncaab:espn:99'}])assert.equal(context(s,{...input,...changes}).rosterMembership,null);
 const r=raw();r.delete('summary:100');assert.equal(buildSnapshot(event,r,asOfTime),null);
});
test('Scenarios receives descriptive current roster without changing historical estimates',()=>{
 const rows=Array.from({length:5},(_,i)=>({sport:'NCAAB',provider:'ESPN',playerId:'12',playerKey:input.playerKey,name:'Example',gameId:String(i+1),date:'2026-12-0'+(i+1),team:'1',opponent:'3',completed:true,minutes:20,points:10,rebounds:4,assists:2,threes:1,steals:0,blocks:0,turnovers:1}));
 const args={...input,stat:'Points',line:9.5},engine=createResearch(rows,{liveEvidence:buildSnapshot(event,raw(),asOfTime)}),result=engine.run(args),base=createResearch(rows).run(args);
 assert.equal(result.scenarios.liveContext.rosterMembership,true);assert.deepEqual(result.scenarios.references,base.scenarios.references);assert.equal(result.scenarios.adjustment,null);assert.equal(result.projection_enabled,false);
 assert.equal(engine.run({...args,asOfTime:undefined}).scenarios.liveContext.rosterMembership,null);
});
