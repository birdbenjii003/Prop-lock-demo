'use strict';
const assert=require('node:assert/strict');
const {load}=require('./multisport-retained-audit.cjs');
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {reliefObservedHistory}=require('./nhl-relief-observed-history.cjs');
const stats=['saves','shotsAgainst','goalsAgainst'];
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const s=await load('NHL'),archive=s.data?.traitPeerArchive;
 assert.equal(s.sourceCounts.games,384);assert.equal(archive?.status,'VERIFIED_PEER_ARCHIVE');assert.equal(archive.rows.length,49965);
 const goalies=s.data.rows.filter(r=>r.role==='GOALIE'),asOf=new Date(Date.parse(goalies.map(r=>r.date).sort().at(-1))+86400000).toISOString().slice(0,10);
 const ids=[...new Set(goalies.map(r=>r.playerKey))].sort();
 const summary={currentObservedGoalies:ids.length,currentReliefPlayers:0,priorReliefPlayersInCurrentGoaliePool:0,priorOnlyReliefPlayers:0,currentWithFive:0,crossSeasonWithFive:0,newFiveWithCurrentRelief:0,newFivePriorOnly:0,currentReliefRows:0,priorReliefRowsForCurrentPlayers:0,latestTeamHistoricalFive:0,referenceEligibleCurrentTeam:0};
 const cohorts=[];
 for(const playerKey of ids){
  const a=goalies.filter(r=>r.playerKey===playerKey).sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId)),last=a.at(-1);
  const h=reliefObservedHistory(a,archive,{playerKey,stat:'saves',line:7.5,asOf,opponent:last.opp,latestTeam:last.team});
  assert.notEqual(h.status,'UNAVAILABLE');
  const n=h.retained.games,p=h.priorSeasonHistory.games,k=h.combined.games;
  assert.equal(k,n+p);assert.equal(h.entryProbability,null);
  let start=a.length-1;while(start>0&&a[start-1].team===last.team)start--;
  const currentStint=a.slice(start).filter(r=>r.goalieRole==='RELIEVER').length;
  summary.currentReliefPlayers+=Number(n>0);summary.priorReliefPlayersInCurrentGoaliePool+=Number(p>0);summary.priorOnlyReliefPlayers+=Number(!n&&p>0);summary.currentWithFive+=Number(n>=5);
  summary.crossSeasonWithFive+=Number(k>=5);summary.newFiveWithCurrentRelief+=Number(n>0&&n<5&&k>=5);summary.newFivePriorOnly+=Number(n===0&&k>=5);
  summary.currentReliefRows+=n;summary.priorReliefRowsForCurrentPlayers+=p;summary.latestTeamHistoricalFive+=Number(h.latestObservedTeamHistory.games>=5);
  summary.referenceEligibleCurrentTeam+=Number(h.referenceEligible&&currentStint>0&&n<5);
  cohorts.push({playerKey,last,n,p,k,currentStint});
 }
 assert.equal(summary.currentReliefRows,33);assert.ok(summary.priorReliefRowsForCurrentPlayers>0);
 const selected=[...cohorts].sort((a,b)=>Number(b.n>0&&b.n<5&&b.k>=5&&b.currentStint>0)-Number(a.n>0&&a.n<5&&a.k>=5&&a.currentStint>0)||b.k-a.k||a.playerKey.localeCompare(b.playerKey))[0];
 const sparse=cohorts.find(c=>c.n>0&&c.k<5&&c.playerKey!==selected.playerKey);
 const historicalOnly=cohorts.find(c=>c.n===0&&c.p>0);
 const session=await openRetainedBrain({sports:['NHL'],asOf},{loader:async()=>s});assert.equal(session.status,'HISTORICAL_SESSION_OPEN');
 const results=[];
 for(const c of [selected,sparse,historicalOnly].filter(Boolean))for(const stat of stats){
  const req={sport:'NHL',playerKey:c.playerKey,role:'GOALIE',goalieRole:'RELIEVER',stat,line:stat==='goalsAgainst'?1.5:7.5,opponent:c.last.opp};
  const old=createWorkspace({NHL:{rows:s.data.rows,traitPeerArchive:{...archive,rows:archive.rows.filter(r=>r.playerKey!==c.playerKey)}}}).run({...req,asOf}),x=session.research(req);
  assert.notEqual(x.status,'UNAVAILABLE',JSON.stringify(x.reason));
  assert.deepEqual(x.details.scenarios,old.details.scenarios);assert.deepEqual(x.details.traitMatch,old.details.traitMatch);assert.deepEqual(x.details.deepDive.all,old.details.deepDive.all);
  const h=x.details.deepDive.extendedReliefHistory;assert.equal(h.combined.games,c.k);assert.equal(h.retained.games,c.n);assert.equal(h.priorSeasonHistory.games,c.p);
  assert.equal(h.upcomingRoleConfirmed,false);assert.equal(x.projection_enabled,false);assert.equal(x.report.overProbability,null);assert.equal(x.calibrationVerified,false);
  const reference=x.report.methods.deepDive.references.find(r=>r.label.includes('cross-season relief'));
  assert.equal(Boolean(reference),c.n>0&&c.n<5&&c.p>0&&c.k>=5&&c.currentStint>0);
  if(reference)assert.equal(reference.value,h.combined.average);
  const one=session.method({...req,method:'deepDive'});assert.deepEqual(one.detail,x.details.deepDive);
  results.push({playerKey:c.playerKey,stat,retained:c.n,prior:c.p,combined:c.k,currentStint:c.currentStint,reference:Boolean(reference),scenariosUnchanged:true,traitMatchUnchanged:true});
 }
 console.log('NHL_RELIEF_PERSONAL_HISTORY_INTEGRATION',JSON.stringify({status:'BOUNDED_PERSONAL_RELIEF_HISTORY_VERIFIED',asOf,summary,results,requests:0,paidRequests:0,projectionEnabled:false,calibrationVerified:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
