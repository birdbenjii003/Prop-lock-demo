'use strict';
const fs=require('node:fs');
const {nbaProviderFetch}=require('./nba-provider');
const {nbaGameContext}=require('./nba-game-context');
const {nbaInjuryCandidateBridge}=require('./nba-injury-candidate-bridge');
const {nbaInjuryRefresh}=require('./nba-injury-refresh');
const TEAMS='ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' ');
function coverageLedger(previous,results,snapshots,now){
 const ledger={};
 for(const team of TEAMS){
  const old=previous?.coverage?.[team];
  ledger[team]={lastPassedAt:null,lastAttemptAt:null,lastResult:'NOT_TESTED'};
  if(old&&typeof old==='object'){
   for(const k of ['lastPassedAt','lastAttemptAt'])if(typeof old[k]==='string'&&Number.isFinite(Date.parse(old[k]))&&Date.parse(old[k])<=now)ledger[team][k]=old[k];
   if(typeof old.lastResult==='string')ledger[team].lastResult=old.lastResult.slice(0,160);
  }
  // Migrate only actual previously accepted candidate snapshots, not reported counts.
  const prior=previous?.snapshots?.find(x=>x?.status==='CANDIDATE_MATCHED'&&x.publicationEnabled===false&&x.snapshot?.team===team&&x.snapshot.reportSubmitted===true&&Number.isFinite(Date.parse(x.snapshot.fetchedAt))&&Date.parse(x.snapshot.fetchedAt)<=now);
  if(prior&&(!ledger[team].lastPassedAt||Date.parse(prior.snapshot.fetchedAt)>Date.parse(ledger[team].lastPassedAt)))ledger[team].lastPassedAt=prior.snapshot.fetchedAt;
 }
 for(const result of results){
  if(!TEAMS.includes(result.team))continue;
  const e=ledger[result.team],at=new Date(now).toISOString();
  e.lastAttemptAt=at;e.lastResult=result.status||result.reason||'UNKNOWN';
  if(snapshots.some(x=>x.snapshot.team===result.team))e.lastPassedAt=at;
 }
 return ledger;
}
async function collect(input,previous,{fetchProvider=nbaProviderFetch,clock=Date.now,limit=8}={}){
 const {candidate,fetchedAt}=input;
 if(!Number.isInteger(limit)||limit<1||limit>8)throw Error('Invalid team request limit');
 const teams=[...new Set(candidate.groups.filter(g=>g.reportSubmitted).map(g=>g.team))].filter(t=>TEAMS.includes(t));
 const ledger=coverageLedger(previous,[],[],clock());
 // Prioritize never-attempted teams, then least recently attempted. This avoids
 // hour-based rotation aliasing with the two-hour cron schedule.
 const selected=teams.sort((a,b)=>(Date.parse(ledger[a].lastAttemptAt)||0)-(Date.parse(ledger[b].lastAttemptAt)||0)||a.localeCompare(b)).slice(0,limit);
 const snapshots=[],results=[];
 for(const team of selected){
  try{
   const [roster,schedule]=await Promise.all([fetchProvider(team,'roster'),fetchProvider(team,'schedule')]);
   const now=clock(),p=roster.players[0];
   const context=nbaGameContext({sport:'NBA',source:'historical',playerKey:'nba:'+p.id,name:p.name,team},roster,schedule,{now});
   if(context.status!=='MATCHED_SOURCE_CONTEXT'){results.push({team,reason:context.reason});continue;}
   const current=nbaInjuryCandidateBridge(candidate,schedule,context,roster,{now,fetchedAt});
   if(current.status!=='CANDIDATE_MATCHED'){results.push({team,reason:current.reason});if(current.diagnostic)console.log('NBA_IDENTITY_DIAGNOSTIC',JSON.stringify(current.diagnostic));continue;}
   const prior=previous?.snapshots?.find(x=>x.snapshot?.team===team&&x.snapshot?.gameId===current.snapshot.gameId)??null;
   const result=nbaInjuryRefresh(prior,current,{now});
   if(!result.snapshot){results.push({team,reason:result.reason});continue;}
   snapshots.push(result.snapshot);
   results.push({team,status:result.status,rows:current.snapshot.entries.length,changes:result.changes});
  }catch(e){results.push({team,reason:String(e.message).slice(0,160)});}
 }
 const now=clock(),coverage=coverageLedger(previous,results,snapshots,now);
 return {schema:1,generatedAt:new Date(now).toISOString(),publicationEnabled:false,eligibleTeams:teams.length,attemptedTeams:selected.length,unsubmittedGroups:candidate.groups.filter(g=>!g.reportSubmitted).length,snapshots,results,coverage,coverageSummary:{leagueTeams:TEAMS.length,everPassed:Object.values(coverage).filter(e=>e.lastPassedAt).length,currentlyMatched:snapshots.length}};
}
async function main(){
 const [source,prior,out]=process.argv.slice(2);
 const read=p=>{if(fs.statSync(p).size>2000000)throw Error('Oversized audit input');return JSON.parse(fs.readFileSync(p,'utf8'));};
 const previous=fs.existsSync(prior)?read(prior):null;
 if(previous&&(previous.schema!==1||previous.publicationEnabled!==false||!Array.isArray(previous.snapshots)))throw Error('Invalid previous audit');
 const result=await collect(read(source),previous);
 fs.writeFileSync(out,JSON.stringify(result));
 console.log(JSON.stringify({eligibleTeams:result.eligibleTeams,attemptedTeams:result.attemptedTeams,matchedTeams:result.snapshots.length,coverageSummary:result.coverageSummary,coverage:result.coverage,results:result.results.map(({team,status,reason,rows,changes})=>({team,status,reason,rows,changeCount:changes?.length}))}));
 if(!result.snapshots.length)throw Error('No verified candidate snapshots');
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={collect,coverageLedger};
