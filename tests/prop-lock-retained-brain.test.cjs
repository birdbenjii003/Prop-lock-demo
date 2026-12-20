'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openRetainedBrain}=require('../scripts/prop-lock-retained-brain.cjs');
const rows=Array.from({length:10},(_,i)=>({playerId:'123',name:'Example Player',gameId:String(i+1),date:'2025-11-'+String(i+1).padStart(2,'0'),team:'ATL',opponent:'BOS',completed:true,minutes:30,points:20,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}));
const nba={data:{rows},source:'NBA_FIXTURE'};
const nfl={data:{profiles:[{source:'imported',sport:'NFL',name:'Example NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))}]},cut:{nflThrough:{season:2025,week:10}},source:'NFL_FIXTURE'};
test('retained session opens one historical scope and keeps cut immutable',async()=>{
 const session=await openRetainedBrain({sports:['NBA','NFL','NHL'],asOf:'2025-11-11',nflThrough:{season:2025,week:10}},{loader:async sport=>sport==='NBA'?nba:sport==='NFL'?nfl:{reason:'MISSING_FIXTURE'}});
 assert.equal(session.status,'HISTORICAL_SESSION_OPEN');assert.equal(session.coverage[2].status,'SOURCE_UNAVAILABLE');assert.equal(session.coverage[0].daysFromCutoff,1);
 const q=session.search({query:'Example',limit:100});assert.equal(q.totalMatches,2);
 const request={sport:'NBA',playerKey:'nba:123',stat:'Points',line:19.5,opponent:'BOS'};
 const report=session.research(request);assert.notEqual(report.status,'UNAVAILABLE');assert.equal(report.projection_enabled,false);
 assert.deepEqual(session.method({...request,method:'deepDive'}).detail,report.details.deepDive);
 assert.equal(session.scan({candidates:[{id:'fixture',...request}]}).researches.length,1);
 assert.equal(session.research({...request,asOf:'2025-11-12'}).reason,'SESSION_CUTOFF_IMMUTABLE');
});
test('separate sources never blend and future-only scope is not loaded',async()=>{
 const later={data:{rows:rows.map(r=>({...r,date:'2025-12-01'}))},source:'LATER'};
 const x=await openRetainedBrain({sports:['NBA'],asOf:'2025-11-11'},{loader:async()=>[nba,later]});assert.equal(x.coverage[0].source,'NBA_FIXTURE');
 const y=await openRetainedBrain({sports:['NBA'],asOf:'2025-11-11'},{loader:async()=>[nba,{...nba,source:'DUPLICATE'}]});assert.equal(y.status,'NO_RETAINED_SOURCES');assert.equal(y.coverage[0].reason,'AMBIGUOUS_RETAINED_SCOPE');
});
test('NFL archive cannot silently align weekly history to explicit date or later cutoff',async()=>{
 for(const args of [{asOf:'2025-11-11'},{asOf:'2025-11-11',nflThrough:{season:2025,week:11}}]){
 const x=await openRetainedBrain({sports:['NFL'],...args},{loader:async()=>nfl});assert.equal(x.status,'NO_RETAINED_SOURCES');}
});
