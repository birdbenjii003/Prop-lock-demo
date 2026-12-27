'use strict';
const assert=require('node:assert/strict');
const {load}=require('./multisport-retained-audit.cjs');
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const {candidates}=require('./nhl-final-research-readiness.cjs');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const cases=[['SKATER',null,'hits'],['SKATER',null,'blockedShots'],['SKATER',null,'penaltyMinutes'],['GOALIE','STARTER','saves'],['GOALIE','STARTER','shotsAgainst'],['GOALIE','STARTER','goalsAgainst']];
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const s=await load('NHL');assert.equal(s.sourceCounts.games,384);assert.equal(s.sourceCounts.traitPeerSource,'VERIFIED_PEER_ARCHIVE');assert.equal(s.sourceCounts.traitPeerRows,49965);
 const asOf=s.data.rows.map(r=>r.date).sort().at(-1),base=createWorkspace({NHL:{rows:s.data.rows}});
 const session=await openRetainedBrain({sports:['NHL'],asOf},{loader:async()=>s});assert.equal(session.status,'HISTORICAL_SESSION_OPEN');
 const results={};
 for(const [role,goalieRole,stat] of cases){
  const c=candidates(s.data.rows,asOf,role,goalieRole)[0];assert.ok(c);
  const req={sport:'NHL',role,stat,playerKey:c.last.playerKey,opponent:c.last.opp,line:Math.floor(c.requested.reduce((n,r)=>n+r.stats[stat],0)/c.requested.length)+.5,...(goalieRole?{goalieRole}:{})};
  const old=base.run({...req,asOf}),x=session.research(req);
  assert.notEqual(x.status,'UNAVAILABLE',JSON.stringify(x.reason));assert.notEqual(old.status,'UNAVAILABLE');
  assert.deepEqual(x.details.deepDive,old.details.deepDive);assert.deepEqual(x.details.scenarios,old.details.scenarios);
  const q=x.details.traitMatch.expandedPeerHistory;
  assert.equal(q.status,'DESCRIPTIVE_EXPANDED_PEER_MATCH');assert.ok(q.sample.appearances>=15&&q.sample.players>=5&&q.sample.games>=5);
  const ref=x.report.methods.traitMatch.references.find(r=>r.label.includes('Prior-season expanded'));
  assert.equal(ref.value,q.sample.production.mean);assert.equal(ref.kind,'HISTORICAL');
  for(const method of ['deepDive','scenarios','traitMatch']){const one=session.method({...req,method});assert.deepEqual(one.detail,x.details[method]);}
  assert.equal(x.projection_enabled,false);assert.equal(x.report.overProbability,null);assert.equal(x.calibrationVerified,false);
  results[[role,goalieRole,stat].filter(Boolean).join(':')]={matches:q.sample.appearances,players:q.sample.players,games:q.sample.games,deepDiveUnchanged:true,scenariosUnchanged:true,allIndividualMethodsMatch:true};
 }
 console.log('NHL_PEER_WORKSPACE_INTEGRATION',JSON.stringify({status:'VERIFIED_RETAINED_PEER_WORKSPACE',asOf,sourceCounts:s.sourceCounts,results,productionEnabled:false,calibrationVerified:false,requests:0}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
