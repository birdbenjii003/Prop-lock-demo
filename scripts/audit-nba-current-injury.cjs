'use strict';
const {nbaProviderFetch}=require('./nba-provider');
const {nbaInjurySchedule}=require('./nba-injury-schedule');
const {nbaInjuryCrosswalk}=require('./nba-injury-crosswalk');
const {nbaInjuryContext}=require('./nba-injury-context');
const fs=require('node:fs');
async function audit(candidate,{fetchProvider=nbaProviderFetch,clock=()=>Date.now(),limit=4}={}){
 const groups=candidate.groups.filter(g=>g.reportSubmitted===true&&g.entries.length>0);
 // Deterministic, bounded sample; each team is queried once.
 const teams=[...new Set(groups.map(g=>g.team))].slice(0,limit);
 const outcomes=[];
 for(const team of teams){
  const schedule=await fetchProvider(team,'schedule');
  const roster=await fetchProvider(team,'roster');
  const now=clock();
  for(const group of groups.filter(g=>g.team===team)){
   const matched=nbaInjurySchedule({...candidate,groups:[group]},schedule,{now});
   if(matched.status!=='SCHEDULE_MATCHED_CANDIDATE'){
    outcomes.push({team,stage:'schedule',reason:matched.reason});continue;
   }
   const g=matched.groups[0];
   const member=roster.players[0];
   const context={status:'MATCHED_SOURCE_CONTEXT',playerKey:'nba:'+member.id,team,
     game:{id:g.gameId,start:g.gameStart,opponent:g.home===team?g.away:g.home,venue:g.home===team?'HOME':'AWAY'},
     rosterFetchedAt:roster.fetchedAt,scheduleFetchedAt:schedule.fetchedAt};
   const report={provider:'NBA_OFFICIAL',extractionStatus:'COMPLETE',sourceUrl:candidate.sourceUrl,sha256:candidate.audit.sha256,reportedAt:candidate.reportedAt,fetchedAt:candidate.fetchedAt,groups:[g]};
   const x=nbaInjuryCrosswalk(context,roster,report,{now});
   if(x.status!=='CANDIDATE_MATCHED'){outcomes.push({team,stage:'roster',reason:x.reason});continue;}
   const profile={sport:'NBA',source:'historical',playerKey:context.playerKey,name:member.name};
   const injury=nbaInjuryContext(profile,context,roster,x.snapshot,[],{now});
   if(injury.status!=='MATCHED_REPORT_CONTEXT'){outcomes.push({team,stage:'context',reason:injury.reason});continue;}
   outcomes.push({team,stage:'matched',rows:x.snapshot.entries.length});
  }
 }
 const accepted=outcomes.filter(x=>x.stage==='matched');
 // Require positive evidence; partial coverage is explicitly not full acceptance.
 const passed=teams.length>0&&accepted.length>0&&outcomes.every(x=>x.stage==='matched');
 return {status:passed?'SAMPLE_RECONCILIATION_PASS':'SAMPLE_RECONCILIATION_UNVERIFIED',teams:teams.length,rows:accepted.reduce((n,x)=>n+x.rows,0),outcomes};
}
if(require.main===module){
 audit(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))).then(result=>{
  console.log(JSON.stringify(result));if(result.status!=='SAMPLE_RECONCILIATION_PASS')process.exitCode=1;
 }).catch(error=>{console.error(error.message);process.exitCode=1;});
}
module.exports={audit};
