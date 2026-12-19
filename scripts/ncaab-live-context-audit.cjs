'use strict';
const assert=require('node:assert/strict');
const {probe}=require('./ncaab-availability-probe.cjs');
const {buildSnapshot,context}=require('./ncaab-live-context.cjs');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {createResearch}=require('./ncaab-research.cjs');
async function main(){
 const raw=new Map(),q=await probe({onEvidence:(label,payload,observedAt)=>raw.set(label,{raw:payload,observedAt})});
 const snapshot=buildSnapshot(q.event,raw,q.asOf);
 const cached=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(cached.report.status,'BOUNDED_HISTORY_READY');assert.equal(cached.report.requests,0);
 const counts={rosters:0,players:0,position:0,status:0,injuryFields:0,nonemptyInjuryFields:0,contextReady:0,historicalPlayers:0,integratedReports:0};
 if(snapshot){
  const asOf=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(q.asOf));
  const history=new Set(cached.rows.map(r=>r.playerKey)),engine=createResearch(cached.rows,{teamEvidence:cached.teamEvidence,liveEvidence:snapshot});
  for(const r of Object.values(snapshot.teams)){
   counts.rosters++;const opponent=r.team===snapshot.event.home?snapshot.event.away:snapshot.event.home;
   for(const p of r.players){
    counts.players++;if(p.position)counts.position++;if(p.providerStatus)counts.status++;if(p.injuryEntries!==null)counts.injuryFields++;if(p.injuryEntries>0)counts.nonemptyInjuryFields++;
    const input={playerKey:p.playerKey,team:r.team,opponent,gameId:snapshot.event.gameId,asOf,asOfTime:q.asOf};
    const live=context(snapshot,input);if(live.status==='PREGAME_ROSTER_CONTEXT')counts.contextReady++;assert.equal(live.availabilityVerified,false);assert.equal(live.confirmedLineup,false);
    if(!history.has(p.playerKey))continue;counts.historicalPlayers++;
    const report=engine.run({...input,stat:'Points',line:10.5});
    if(report.scenarios?.liveContext?.status==='PREGAME_ROSTER_CONTEXT')counts.integratedReports++;
    if(report.scenarios)assert.equal(report.scenarios.adjustment,null);
   }
  }
 }
 const sourceDiagnostics=Object.fromEntries([...raw].filter(([k])=>k.startsWith('roster:')).map(([k,v])=>[k,{timestamp:v.raw?.timestamp??null,season:v.raw?.season?.year??null}]));
 console.log('NCAAB_LIVE_CONTEXT_AUDIT',JSON.stringify({status:snapshot&&counts.contextReady?'BOUNDED_ROSTER_CONTEXT_OBSERVED':'SOURCE_CONTEXT_WITHHELD',event:q.event,counts,sourceDiagnostics,requests:q.requests,historyRequests:cached.report.requests,sourceDiagnosticsSummary:q.diagnostics,availabilityVerified:false,confirmedLineup:false,productionEnabled:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
