'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{audit,candidates}=require('../scripts/nhl-final-research-readiness.cjs');
function fixture(){
 const a=[];
 for(const [playerId,role,goalieRole,depth] of [[1,'SKATER',null,7],[2,'SKATER',null,2],[3,'GOALIE','STARTER',7],[4,'GOALIE','STARTER',2],[5,'GOALIE','RELIEVER',7],[6,'GOALIE','RELIEVER',2]]){
  for(let i=0;i<depth;i++){
   const isGoalie=role==='GOALIE';
   a.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,name:'Fixture '+playerId,role,position:isGoalie?'G':'C',goalieRole,gameId:String(2025020000+i),date:'2025-10-'+String(i+1).padStart(2,'0'),team:'10',opp:'8',venueSide:'home',seconds:isGoalie?(goalieRole==='STARTER'?3600:900):1200,stats:isGoalie?{saves:10,shotsAgainst:11,goalsAgainst:1}:{goals:0,assists:1,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}});
  }
 }
 return a;
}
test('all 14 scopes are exercised, sparse evidence stays sparse and projection remains disabled',()=>{
 const x=audit(fixture());assert.equal(x.reports,28);assert.equal(x.cutoffRechecks,3);assert.equal(Object.keys(x.scopes).length,14);assert.equal(x.projectionEnabled,false);
 assert.equal(x.scopes['GOALIE:RELIEVER:saves'].sparsestObserved.scenarios,'INSUFFICIENT_HISTORY');
 assert.equal(x.scopes['GOALIE:RELIEVER:saves'].conditionalBenchmark,'PERSONAL_RATE_NOT_IMPROVED');
});
test('candidate selection uses strict cutoff and latest team stint',()=>{
 const a=fixture();const v=a.find(r=>r.playerId===5&&r.date==='2025-10-06');v.team='11';v.goalieRole='STARTER';
 const c=candidates(a,'2025-10-07','GOALIE','RELIEVER').find(c=>c.last.playerId===5);
 assert.equal(c.requested.length,5);assert.equal(c.stint.length,0);assert.equal(c.last.team,'11');
});
test('duplicates fail rather than inflate readiness',()=>{const a=fixture();assert.throws(()=>audit([...a,a[0]]),/duplicate normalized identity/);});
