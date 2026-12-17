'use strict';
const assert=require('node:assert/strict');
const {audit,verify}=require('./nhl-deep-dive-integration-audit.cjs');
const {run}=require('./nhl-research.cjs');
const rows=[];
for(const role of ['SKATER','GOALIE'])for(let p=0;p<4;p++)for(let i=0;i<(p===2?3:13);i++){
 const playerId=(role==='SKATER'?1:11)+p,goalieRole=role==='GOALIE'?(p===3&&i>=9?'RELIEVER':'STARTER'):null;
 rows.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,role,position:role==='SKATER'?'C':'G',goalieRole,team:String(p+1),opp:'9',date:'2025-11-'+String(i+1).padStart(2,'0'),gameId:String(100*p+i+1),seconds:role==='SKATER'?1200:goalieRole==='RELIEVER'?600:3600,venueSide:'home',stats:role==='SKATER'?{goals:0,assists:1,points:1,shots:i%4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}:{saves:20+i,shotsAgainst:22+i,goalsAgainst:2}});
}
const q=audit(rows);assert.equal(q.status,'BOUNDED_DEEP_DIVE_INTEGRATION_AUDIT');assert.equal(Object.keys(q.results).length,11);
const opts={playerKey:'nhl:14',role:'GOALIE',stat:'saves',line:25.5,asOf:'2025-11-13',opponent:'9',goalieRole:'STARTER'};
const prior=rows.filter(r=>r.date<opts.asOf),own=prior.filter(r=>r.playerKey===opts.playerKey);
const s=verify(run(prior,opts),own,opts);
assert.equal(s.history.all.games,12);assert.equal(s.requestedRoleHistory.all.games,9);assert.equal(s.history.currentRole.games,3);assert.equal(s.roleScope.requestedRoleMatchesHistory,false);
assert.ok(s.warnings.includes('REQUESTED_GOALIE_ROLE_DIFFERS_FROM_LATEST_HISTORY'));
assert.equal(s.alternateReferences.baseline,null);
assert.deepEqual(run(rows,opts).deepDive,run(prior,opts).deepDive);
console.log('NHL_DEEP_DIVE_INTEGRATION_AUDIT_PASS');
