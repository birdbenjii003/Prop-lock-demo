'use strict';
// One event, two books, one independent schedule and both team rosters.
// Reports counts only. Does not publish data or assert independently verified lines.
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {probeBothBooks}=require('./prop-lock-sgo-probe.cjs');
const {reviewProviderSnapshot}=require('./prop-lock-provider-identity.cjs');
const {createScheduleSource,attachScheduleReview}=require('./prop-lock-market-schedule.cjs');
const {createRosterSource}=require('./prop-lock-market-roster.cjs');
async function integratedProbe({session,marketSource,scheduleSource=createScheduleSource(),rosterSource=createRosterSource()}={}){
 if(!session||session.status!=='HISTORICAL_SESSION_OPEN'||!session.coverage?.some(c=>c.sport==='NBA'&&c.status==='ARCHIVE_LOADED_UNVERIFIED'))return {status:'UNAVAILABLE',reason:'NBA_HISTORY_UNAVAILABLE_BEFORE_PROVIDER_FETCH',totalRequests:0};
 return probeBothBooks(marketSource,'NBA',{onSnapshots:async(a,b)=>{
  const reviewed=[a,b].map(x=>reviewProviderSnapshot(session,x)),markets=reviewed.flatMap(x=>x.markets);
  const identityCounts=reviewed.map(x=>x.identityReview),snapshot={...a,markets};
  const scheduled=await attachScheduleReview(snapshot,scheduleSource),rostered=await rosterSource.check(scheduled);
  const schedule=scheduled.scheduleReview,roster=rostered.rosterReview;
  return {status:schedule?.status==='INDEPENDENT_SCHEDULE_MATCH'&&roster?.status==='ROSTER_COMPARISON_COMPLETE'&&roster.corroborated>0?'PARTIAL_LIVE_CONTEXT_CORROBORATED':'CONTEXT_INCONCLUSIVE',reviewed:markets.length,historicalCandidates:identityCounts.reduce((n,x)=>n+(x?.historicalCandidates??0),0),scheduleStatus:schedule?.status??null,scheduleReason:schedule?.reason??null,rosterStatus:roster?.status??null,rosterReason:roster?.reason??null,rosterCorroborated:roster?.corroborated??0,independentRequests:(schedule?.requests??0)+(rostered.rosterRequests??0),marketLineVerified:false,currentRosterVerified:false,upcomingAvailabilityVerified:false};
 }});
}
if(require.main===module)(async()=>{
 const session=await openRetainedBrain({sports:['NBA']});const result=await integratedProbe({session});console.log('INTEGRATED_MARKET_PROBE',JSON.stringify(result));if(result.status!=='SHARED_EVENT_TWO_BOOKS_RECEIVED_UNVERIFIED'||result.context?.status!=='PARTIAL_LIVE_CONTEXT_CORROBORATED')process.exitCode=1;
})().catch(()=>{console.log('INTEGRATED_MARKET_PROBE',JSON.stringify({status:'UNAVAILABLE',reason:'PROBE_FAILED'}));process.exitCode=1;});
module.exports={integratedProbe};
