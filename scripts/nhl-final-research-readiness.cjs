'use strict';
// Bounded integration audit of the retained opening-window cache. No live or predictive release.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {run,fields}=require('./nhl-research.cjs');
const {reliefBenchmark}=require('./nhl-relief-benchmark-policy.cjs');
const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs');
const {conflictReasons,pendingReasons}=require('./nhl-history-foundation.cjs');
const scopes=[['SKATER',null],['GOALIE','STARTER'],['GOALIE','RELIEVER']];
const order=(a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId);
const key=r=>r.playerKey+':'+r.gameId;
const count=(a,stat,line)=>({games:a.length,average:a.length?a.reduce((s,r)=>s+r.stats[stat],0)/a.length:null,above:a.filter(r=>r.stats[stat]>line).length,below:a.filter(r=>r.stats[stat]<line).length,equal:a.filter(r=>r.stats[stat]===line).length});
function candidates(rows,asOf,role,goalieRole){
 const grouped=new Map();
 for(const r of rows)if(r.role===role&&r.date<asOf){const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 return [...grouped.values()].map(a=>{
  a.sort(order);
  const last=a.at(-1),requested=a.filter(r=>goalieRole===null||r.goalieRole===goalieRole);
  let start=a.length-1;while(start>0&&a[start-1].team===last.team)start--;
  const stint=goalieRole===null?requested:a.slice(start).filter(r=>r.goalieRole===goalieRole);
  return {a,last,requested,stint};
 }).filter(c=>c.requested.length).sort((a,b)=>b.stint.length-a.stint.length||b.requested.length-a.requested.length||a.last.playerKey.localeCompare(b.last.playerKey));
}
function verify(q,c,opts){
 assert.notEqual(q.status,'UNAVAILABLE',JSON.stringify({opts,reason:q.reason}));
 assert.deepEqual(q.deepDive.all,count(c.requested,opts.stat,opts.line),'historical requested scope');
 assert.ok(q.deepDive.researchSummary&&q.scenarios.researchSummary&&q.traitMatch.researchSummary);
 assert.equal(q.deepDive.roleScope.historicalTeam,c.last.team);
 if(opts.goalieRole!==null){
  assert.deepEqual(q.deepDive.chronologicalOverview.all,count(c.a,opts.stat,opts.line));
  for(const m of [q.scenarios,q.traitMatch]){
   assert.equal(m.roleContext.latestObservedTeam,c.last.team);
   assert.equal(m.roleContext.latestTeamStintRoleGames,c.stint.length);
   assert.equal(m.roleContext.upcomingRoleConfirmed,false);
  }
  if(!c.stint.length){
   assert.equal(q.scenarios.status,'REQUESTED_ROLE_UNOBSERVED_IN_LATEST_TEAM_STINT');
   assert.equal(q.traitMatch.status,q.scenarios.status);
   assert.ok(q.references.every(r=>r.method==='Deep Dive'));
  }
 }
 if(c.stint.length<5)assert.notEqual(q.scenarios.status,'HYPOTHETICAL_ICE_TIME');
 if(opts.goalieRole==='RELIEVER'){
  assert.equal(q.reliefBenchmark.reason,'AUDIT_NOT_YET_AVAILABLE_AS_OF');
  assert.ok(q.missing.includes('RELIEF_ENTRY_AND_WORKLOAD_UNVERIFIED'));
 }else assert.equal(q.reliefBenchmark,undefined);
 for(const m of [q.deepDive.researchSummary,q.scenarios.researchSummary,q.traitMatch.researchSummary]){
  assert.equal(m.productionEnabled,false);assert.equal(m.overProbability,null);assert.equal(m.underProbability,null);
 }
 assert.equal(q.projection_enabled,false);assert.equal(q.overProbability,null);assert.equal(q.underProbability,null);assert.equal(q.adjustedRange,null);
 assert.equal(q.evidenceDependence.combinedScore,null);assert.equal(q.evidenceDependence.independentMethods,false);
 assert.ok(q.references.every(r=>['HISTORICAL','CONDITIONAL'].includes(r.kind)&&Number.isFinite(r.value)));
}
function audit(rows){
 assert.equal(new Set(rows.map(key)).size,rows.length,'duplicate normalized identity');
 const dates=[...new Set(rows.map(r=>r.date))].sort();
 assert.ok(dates.length>=2,'date coverage');
 const asOf=dates.at(-1),past=rows.filter(r=>r.date<asOf);
 const results={};let reports=0,cutoffRechecks=0;
 for(const [role,goalieRole] of scopes){
  const a=candidates(rows,asOf,role,goalieRole);
  assert.ok(a.length>=2,'Missing role cohort '+role+':'+goalieRole);
  const deep=a[0],sparse=[...a].reverse().find(c=>c.last.playerKey!==deep.last.playerKey);
  for(const stat of fields[role]){
   const cohort={};
   for(const [label,c] of [['deepestObserved',deep],['sparsestObserved',sparse]]){
    const opts={playerKey:c.last.playerKey,role,goalieRole,stat,line:Math.floor(c.requested.reduce((s,r)=>s+r.stats[stat],0)/c.requested.length)+.5,asOf,opponent:c.last.opp};
    const q=run(past,opts);verify(q,c,opts);reports++;
    // One full-vs-prior equality test per role, including the latest date's unseen observations.
    if(stat===fields[role][0]&&label==='deepestObserved'){
     assert.deepEqual(run(rows,opts),q,'Future/same-date row changed report: '+role+':'+goalieRole);cutoffRechecks++;
    }
    cohort[label]={historicalAppearances:c.requested.length,latestTeamRoleAppearances:c.stint.length,deepDive:q.deepDive.status,scenarios:q.scenarios.status,traitMatch:q.traitMatch.status};
   }
   if(goalieRole==='RELIEVER'){
    const b=reliefBenchmark(stat,'2026-12-27');assert.equal(b.status,'PERSONAL_RATE_NOT_IMPROVED');assert.equal(b.personalRateApprovedForPrediction,false);assert.equal(b.baselineApprovedForPrediction,false);
    cohort.conditionalBenchmark=b.status;
   }
   results[[role,goalieRole,stat].filter(Boolean).join(':')]=cohort;
  }
 }
 assert.equal(Object.keys(results).length,14);
 return {status:'BOUNDED_HISTORICAL_RESEARCH_READINESS_VERIFIED',asOf,reports,cutoffRechecks,scopes:results,projectionEnabled:false,calibrationVerified:false,liveReady:false,limitations:['Deepest and sparsest observed examples per role; not a universal player coverage or accuracy test.','Historical relief samples may be insufficient and are not pregame role proof.','No live market, availability, deployment or prospective calibration validation.']};
}
async function main(){
 const dir=process.env.NHL_CACHE_DIR||'.nhl-cache',names=fs.readdirSync(dir);
 const read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 const schedules=names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n));
 assert.equal(schedules.length,32,'32 cached schedules required');
 const games=mergeSchedules(schedules.map(read)).slice(0,384);
 assert.equal(games.length,384,'384 retained games required');
 const x=await collectBatch(games,new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')])),()=>{throw Error('FETCH_PROHIBITED');},0,true);
 assert.equal(x.requests,0);assert.equal(x.reused,384);assert.equal(x.failures.length,0);
 assert.equal(x.completed.length+x.partial.length,384);assert.equal(x.teamsCovered,32);
 const excluded=x.withheld.filter(r=>r.reason!=='NO_ICE_TIME');
 assert.ok(excluded.every(r=>[...conflictReasons,...pendingReasons].includes(r.reason)));
 const blocked=new Set(excluded.map(r=>r.playerId+':'+r.gameId));
 assert.ok(x.rows.every(r=>!blocked.has(r.playerId+':'+r.gameId)),'Quarantined row admitted');
 const report={...audit(x.rows),archive:{games:games.length,completed:x.completed.length,partial:x.partial.length,teams:x.teamsCovered,rows:x.rows.length,reliefRows:x.rows.filter(r=>r.goalieRole==='RELIEVER').length,excluded:excluded.length,requests:x.requests},paidRequests:0};
 console.log('NHL_FINAL_RESEARCH_READINESS',JSON.stringify(report));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={audit,candidates,verify};
