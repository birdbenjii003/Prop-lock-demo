'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {replay,latestEligible,audit}=require('../scripts/ncaab-current-cache-research.cjs');
const now=Date.parse('2026-12-19T15:00:00Z');
test('cache replay rejects mismatched identity, season, nonfinal, or future events',()=>{
 const c={id:'100',date:'2026-12-18T20:00:00Z',status:{type:{name:'STATUS_FINAL',completed:true}},competitors:[{homeAway:'home',team:{id:'1'}},{homeAway:'away',team:{id:'2'}}]};
 const raw={header:{id:'100',competitions:[c]}};
 assert.equal(replay(raw,{gameId:'101',season:2027,now}).status,'CACHE_IDENTITY_UNVERIFIED');
 assert.equal(replay(raw,{gameId:'100',season:2026,now}).status,'CACHE_IDENTITY_UNVERIFIED');
 assert.equal(replay(raw,{gameId:'100',season:2027,now:Date.parse('2026-12-17')}).status,'CACHE_IDENTITY_UNVERIFIED');
 assert.equal(replay({...raw,header:{...raw.header,competitions:[{...c,status:{type:{name:'STATUS_SCHEDULED',completed:false}}}]}},{gameId:'100',season:2027,now}).status,'CACHE_IDENTITY_UNVERIFIED');
 assert.equal(replay(raw,{gameId:'100',season:2027,now}).rows.length,0);
});
function fixture(){
 const rows=[],games=[],teamEvidence=new Map();
 for(let i=1;i<=22;i++){
  const date='2026-11-'+String(i).padStart(2,'0'),gid=String(100+i);
  games.push({id:gid,start:date+'T20:00:00Z'});
  for(let p=1;p<=12;p++){
   const team=p<=6?'1':'2',opponent=team==='1'?'2':'1';
   rows.push({sport:'NCAAB',provider:'ESPN',playerId:String(p),playerKey:'ncaab:espn:'+p,name:'Fixture '+p,gameId:gid,date,team,opponent,venueSide:team==='1'?'home':'away',completed:true,minutes:20,points:10,rebounds:4,assists:2,threes:1,steals:1,blocks:0,turnovers:1});
  }
  teamEvidence.set(gid,{date,status:'RECONCILED',teams:['1','2'].map(team=>({team,checks:{Points:{status:'MATCH',observed:60,source:60}}}))});
 }
 return {rows,games,teamEvidence};
}
test('held-out selection requires five strictly earlier same-team appearances',()=>{
 const {rows}=fixture();assert.equal(latestEligible(rows).length,12);
 assert.equal(latestEligible(rows.filter(r=>r.date<='2026-11-05')).length,0);
});
test('paired cumulative replay counts same target cases; source context and peer gate stay descriptive',()=>{
 const q=audit(fixture());assert.equal(q.heldOutPlayers,12);assert.equal(q.reportsPerArm,132);assert.equal(q.comparisonGames,20);
 assert.equal(q.stats.Points.cumulative.sourceOpponentReady,12);assert.equal(q.stats.Points.cumulative.comparablePeerReady,12);assert.equal(q.stats.Points.recent20.reports,12);assert.equal(q.stats.Rebounds.cumulative.sourceOpponentReady,0);assert.equal(q.productionEnabled,false);assert.equal(q.calibrationVerified,false);
});
