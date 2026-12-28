'use strict';
const {report}=require('./research-evidence-core');
const {reliefBenchmark}=require('./nhl-relief-benchmark-policy.cjs');
const {reliefObservedHistory}=require('./nhl-relief-observed-history.cjs');
const {expandedPeerHistory}=require('./nhl-trait-peer-extension.cjs');
const {complete}=require('./nhl-trait-expanded.cjs');
const {opponentFoundation}=require('./nhl-trait-opponent-foundation.cjs');
const {traitSummary}=require('./nhl-trait-summary.cjs');
const {traitConflicts}=require('./nhl-trait-conflicts.cjs');
const {adaptiveWeighting}=require('./nhl-trait-adaptive-weighting.cjs');
const {productionDrivers}=require('./nhl-trait-production-drivers.cjs');
const {matchupTime}=require('./nhl-trait-matchup-time.cjs');
const {comparablePlayers}=require('./nhl-trait-comparable-players.cjs');
const {opponentProfile}=require('./nhl-trait-opponent-profile.cjs');
const {detailedProfile}=require('./nhl-trait-detailed-profile.cjs');
const {profile,compare,opponentEvidence}=require('./nhl-trait-profile.cjs');
const {gameEnvironment}=require('./nhl-scenario-game-environment.cjs');
const {scenarioSummary}=require('./nhl-scenario-summary.cjs');
const {liveContext}=require('./nhl-scenario-live-context.cjs');
const {scenarioConflicts}=require('./nhl-scenario-conflicts.cjs');
const {interactions}=require('./nhl-scenario-interactions.cjs');
const {opponentEnvironment}=require('./nhl-scenario-opponent-environment.cjs');
const {gameScript}=require('./nhl-scenario-game-script.cjs');
const {redistribution}=require('./nhl-scenario-redistribution.cjs');
const {personnelImpact}=require('./nhl-scenario-personnel-impact.cjs');
const {personnel}=require('./nhl-scenario-personnel.cjs');
const {environment}=require('./nhl-scenario-environment.cjs');
const {workloadScenarios}=require('./nhl-scenario-workload.cjs');
const {conditions}=require('./nhl-scenario-conditions.cjs');
const {summarize}=require('./nhl-deep-dive-summary.cjs');
const {alternateReferences}=require('./nhl-deep-dive-alternate-references.cjs');
const {conflicts}=require('./nhl-deep-dive-conflicts.cjs');
const {lineConsistency}=require('./nhl-deep-dive-line-consistency.cjs');
const {distribution}=require('./nhl-deep-dive-distribution.cjs');
const {opponentAdjustment}=require('./nhl-deep-dive-opponent-adjustment.cjs');
const {matchup}=require('./nhl-deep-dive-matchup.cjs');
const {adaptiveUsageWeighting}=require('./nhl-deep-dive-adaptive-usage-weighting.cjs');
const {candidates}=require('./nhl-deep-dive-weighting.cjs');
const {advancedUsage}=require('./nhl-deep-dive-advanced-usage.cjs');
const {usage}=require('./nhl-deep-dive-usage.cjs');
const {opportunityVolume}=require('./nhl-deep-dive-opportunity-volume.cjs');
const {opportunity}=require('./nhl-deep-dive-opportunity.cjs');
const {context}=require('./nhl-hockey-context.cjs');
const {fields}=require('./nhl-history-foundation.cjs');
const {verifiedRecovery}=require('./nhl-goalie-gap-recovery.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const summary=(a,stat,line)=>({games:a.length,average:a.length?mean(a.map(r=>r.stats[stat])):null,above:a.filter(r=>r.stats[stat]>line).length,below:a.filter(r=>r.stats[stat]<line).length,equal:a.filter(r=>r.stats[stat]===line).length});
function valid(r){
 if(r?.sport!=='NHL'||!Number.isSafeInteger(r.playerId)||r.playerId<=0||r.playerKey!=='nhl:'+r.playerId||!id(r.gameId)||!date(r.date)||!id(r.team)||!id(r.opp)||r.team===r.opp||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!fields[r.role]?.every(k=>count(r.stats?.[k])))return false;
 const s=r.stats;
 return r.role==='SKATER'?s.points===s.goals+s.assists&&s.goals<=s.shots&&s.powerPlayGoals<=s.goals:(r.goalieEventRecovery?verifiedRecovery(r):s.saves+s.goalsAgainst===s.shotsAgainst);
}
function deepDive(own,stat,line,opponent){
 const workload=usage(own,{stat,opponent});
 const consistency=distribution(own,stat,line);
 const weighting=candidates(own,stat);
 const matchupHistory=matchup(own,stat,line,opponent);
 const opportunityEvidence=opportunity(own,{opponent});
 const conflictAnalysis=conflicts({line,consistency,weighting,matchupHistory,usage:workload,opportunity:opportunityEvidence});
 const all=summary(own,stat,line),recent=summary(own.slice(-10),stat,line),h2h=summary(own.filter(r=>r.opp===opponent),stat,line);
 const venue=Object.fromEntries(['home','away'].map(side=>[side,summary(own.filter(r=>r.venueSide===side),stat,line)]));
 const d={status:own.length<5?'INSUFFICIENT_HISTORY':'OBSERVED_HISTORY',all,recent,h2h,venue,usage:workload,advancedUsage:advancedUsage(own,{stat,line,opponent}),adaptiveUsageWeighting:adaptiveUsageWeighting(own,{stat}),consistency,lineConsistency:lineConsistency(own,{stat,line,opponent}),conflictAnalysis,weighting,matchupHistory,opportunity:opportunityEvidence,opportunityVolume:opportunityVolume(own,{stat,line,opponent})};
 if(own.length>=5){
  const a=own.map(r=>r.stats[stat]).sort((a,b)=>a-b);
  d.range={low:a[Math.floor((a.length-1)*.1)],high:a[Math.ceil((a.length-1)*.9)]};
 }
 d.alternateReferences=alternateReferences(d,{line});
 return {...d,researchSummary:summarize(d,{stat,line,opponent})};
}
const rate=(a,stat)=>60*a.reduce((s,r)=>s+r.stats[stat],0)/a.reduce((s,r)=>s+r.seconds,0);
function scenarios(own,stat,customMinutes){
 const a=own.slice(-10);
 if(a.length<5)return {status:'INSUFFICIENT_HISTORY'};
 if(new Set(a.map(r=>r.team)).size!==1)return {status:'MIXED_TEAM_WINDOW'};
 const r=rate(a,stat),m=a.map(x=>x.seconds/60);
 const assumptions=[{label:'Observed lower ice time',minutes:Math.min(...m)},{label:'Observed average ice time',minutes:mean(m)},{label:'Observed upper ice time',minutes:Math.max(...m)}];
 if(customMinutes!==null)assumptions.push({label:'Custom ice time assumption',minutes:customMinutes});
 const references=assumptions.map(x=>({...x,estimate:x.minutes*r}));
 return {status:'HYPOTHETICAL_ICE_TIME',unit:'minutes',rate:r,references,range:{low:Math.min(...references.map(x=>x.estimate)),high:Math.max(...references.map(x=>x.estimate))}};
}
function traitMatch(own,peers,role,stat,line,opponent){
 if(!opponent)return {status:'OPPONENT_UNAVAILABLE'};
 const recent=own.slice(-10),pos=recent.at(-1)?.position;
 if(recent.length<5||new Set(recent.map(r=>r.team)).size!==1||(role==='SKATER'&&(!['C','L','R','D'].includes(pos)||recent.some(r=>r.position!==pos))))return {status:'INSUFFICIENT_PLAYER_TRAITS'};
 const workload=mean(recent.map(r=>r.seconds)),production=rate(recent,stat),matched=[];
 for(const a of peers.values())for(let i=5;i<a.length;i++){
  const g=a[i];if(g.opp!==opponent||(role==='SKATER'&&g.position!==pos))continue;
  const prior=a.slice(Math.max(0,i-10),i).filter(r=>r.date<g.date);
  if(prior.length<5||prior.some(r=>r.team!==g.team||(role==='SKATER'&&r.position!==pos)))continue;
  if(Math.abs(mean(prior.map(r=>r.seconds))-workload)>Math.max(120,workload*.25)||Math.abs(rate(prior,stat)-production)>Math.max(.03,production*.3))continue;
  if(!compare(recent,prior,role).compatible)continue;
  matched.push({row:g,baseline:mean(prior.map(r=>r.stats[stat]))});
 }
 const sample=summary(matched.map(x=>x.row),stat,line),players=new Set(matched.map(x=>x.row.playerKey)).size,uniqueGames=new Set(matched.map(x=>x.row.gameId)).size;
 const enough=sample.games>=15&&players>=5&&uniqueGames>=5;
 return {status:enough?'DESCRIPTIVE_PEER_MATCH':'INSUFFICIENT_PEER_SAMPLE',sample,players,uniqueGames,meanBaseline:enough?mean(matched.map(x=>x.baseline)):null,meanDelta:enough?mean(matched.map(x=>x.row.stats[stat]-x.baseline)):null};
}
function run(rows,{playerKey,role,stat,line,asOf,opponent=null,goalieRole=null,customMinutes=null,gameContext=null,gameDate=null,requestedVenue=null}={},priorPeerArchive=null){
 const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null});
 if(!Array.isArray(rows)||typeof playerKey!=='string'||!/^nhl:[1-9]\d*$/.test(playerKey)||!fields[role]?.includes(stat)||!Number.isFinite(line)||line<0||!date(asOf)||(opponent!==null&&!id(String(opponent)))||(customMinutes!==null&&(!Number.isFinite(customMinutes)||customMinutes<0||customMinutes>65)))return fail('INVALID_INPUT');
 if(goalieRole!==null&&(role!=='GOALIE'||!['STARTER','RELIEVER'].includes(goalieRole)))return fail('INVALID_GOALIE_ROLE');
 opponent=opponent===null?null:String(opponent);
 const relevant=rows.filter(r=>r?.role===role);
 if(!relevant.every(valid)||new Set(relevant.map(r=>r.playerKey+':'+r.gameId)).size!==relevant.length)return fail('HISTORY_CONFLICT');
 const groups=new Map();
 for(const r of relevant.filter(r=>r.date<asOf&&(goalieRole===null||r.goalieRole===goalieRole))){if(!groups.has(r.playerKey))groups.set(r.playerKey,[]);groups.get(r.playerKey).push(r);}
 for(const a of groups.values())a.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const requestedHistory=groups.get(playerKey)||[];groups.delete(playerKey);
 // Preserve actual chronological goalie-role boundaries in Deep Dive. Scenario and Trait Match
 // retain their separate requested-role samples.
 const deepOwn=relevant.filter(r=>r.playerKey===playerKey&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 if(!deepOwn.length)return fail('PLAYER_HISTORY_UNAVAILABLE');
 const latest=deepOwn.at(-1),historicalGoalieRole=role==='GOALIE'?(latest.goalieRole??null):null;
 // Determine the observed team stint before filtering by requested role. A goalie may
 // have changed teams or returned to an earlier team without playing that role yet.
 let teamStart=deepOwn.length-1;
 while(teamStart>0&&deepOwn[teamStart-1].team===latest.team)teamStart--;
 const currentTeamHistory=deepOwn.slice(teamStart);
 const explicitGoalie=role==='GOALIE'&&goalieRole!==null;
 const own=explicitGoalie?currentTeamHistory.filter(r=>r.goalieRole===goalieRole):requestedHistory;
 const blocked=explicitGoalie&&!own.length;
 const roleContext=explicitGoalie?{status:blocked?'REQUESTED_ROLE_UNOBSERVED_IN_LATEST_TEAM_STINT':'DESCRIPTIVE_LATEST_TEAM_STINT',latestObservedTeam:latest.team,latestObservedDate:latest.date,teamStintStart:currentTeamHistory[0].date,requestedRole:goalieRole,allTeamRoleGames:requestedHistory.length,latestTeamStintRoleGames:own.length,latestRoleObservedDate:own.at(-1)?.date??null,upcomingTeamConfirmed:false,upcomingRoleConfirmed:false}:null;
 const deepPeers=new Map();
 for(const r of relevant)if(r.playerKey!==playerKey&&r.date<asOf){const a=deepPeers.get(r.playerKey)??[];a.push(r);deepPeers.set(r.playerKey,a);}
 const d=deepDive(deepOwn,stat,line,opponent),s=blocked?{status:roleContext.status}:role==='GOALIE'&&goalieRole===null?{status:'GOALIE_ROLE_REQUIRED'}:scenarios(own,stat,customMinutes),t=blocked?{status:roleContext.status}:role==='GOALIE'&&goalieRole===null?{status:'GOALIE_ROLE_REQUIRED'}:traitMatch(own,groups,role,stat,line,opponent);
 d.roleScope={historicalTeam:latest.team,historicalPosition:latest.position??null,historicalGoalieRole,requestedGoalieRole:goalieRole,requestedRoleMatchesHistory:role==='GOALIE'&&goalieRole!==null?goalieRole===historicalGoalieRole:null,upcomingRoleConfirmed:false,...(roleContext?{requestedRoleContext:roleContext}:{})};
 d.opponentAdjustment=opponentAdjustment(deepOwn,deepPeers,{role,stat,opponent,asOf,goalieRole});
 d.alternateReferences=alternateReferences(d,{line});
 d.researchSummary=summarize(d,{stat,line,opponent});
 // Keep the established requested-role overview contract for consumers of all/recent/h2h/venue/range.
 // The actual chronological analysis remains in researchSummary and the advanced evidence fields.
 if(role==='GOALIE'&&goalieRole!==null){
  d.chronologicalOverview={status:d.status,all:d.all,recent:d.recent,h2h:d.h2h,venue:d.venue,range:d.range??null};
  const empty=summary([],stat,line);
  const scoped=requestedHistory.length?deepDive(requestedHistory,stat,line,opponent):{status:'NO_REQUESTED_ROLE_HISTORY',all:empty,recent:empty,h2h:empty,venue:{home:empty,away:empty}};
  for(const k of ['status','all','recent','h2h','venue'])d[k]=scoped[k];
  if(scoped.range)d.range=scoped.range;else delete d.range;
  d.researchSummary.historyScope='ALL_CHRONOLOGICAL_APPEARANCES';
  d.researchSummary.requestedRoleHistory={goalieRole,scope:'ALL_OBSERVED_TEAMS',context:roleContext,status:d.status,all:d.all,recent:d.recent,h2h:d.h2h,venue:d.venue,range:d.range?{...d.range,kind:'OBSERVED_HISTORICAL_RANGE'}:null};
 }
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.opponentEnvironment=opponentEnvironment(rows.filter(valid),{opponent,asOf});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.personnel=personnel(own,rows.filter(valid),{stat,line,asOf});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.environment=environment(own,{stat,line,role});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.workloadSensitivity=workloadScenarios(own,{stat,line,customMinutes});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.interactions=interactions(own,{stat,line,role,opponent,asOf,workload:s.workloadSensitivity});
 if(s.status==='HYPOTHETICAL_ICE_TIME')s.conditions=conditions(own,{stat,line,role,opponent});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.conflictAnalysis=scenarioConflicts(s,line);
 s.liveContext=liveContext(gameContext,{playerKey,team:latest.team,opponent,asOf,role});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.gameEnvironment=gameEnvironment(rows.filter(valid),{team:own.at(-1).team,opponent,asOf,requestedVenue});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.personnelImpact=personnelImpact(own,rows.filter(valid),{role,stat,line,asOf,opponent});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.redistribution=redistribution(own,rows.filter(valid),{role,asOf});
 if(!blocked&&s.status!=='GOALIE_ROLE_REQUIRED')s.gameScript=gameScript(own,rows.filter(valid),{role,stat,line,asOf,opponent});
 s.researchSummary=scenarioSummary(s,{stat,line,role,opponent});
 if(!blocked){
 t.detailedProfile=detailedProfile(own,{role,asOf,goalieRole});
 t.comparablePlayers=comparablePlayers(own,relevant,{role,stat,asOf,playerKey,goalieRole});
 t.matchupTime=matchupTime(own,relevant,{role,stat,line,asOf,playerKey,opponent,goalieRole});
 t.productionDrivers=productionDrivers(t.matchupTime,{role,stat,line});
 t.adaptiveWeighting=adaptiveWeighting(t.matchupTime,{asOf,line});
 t.opponentProfile=opponentProfile(relevant,{role,position:own.at(-1).position,goalieRole,opponent,asOf,playerKey,stat,line});
 t.opponentFoundation=opponentFoundation(relevant,{role,stat,line,opponent,asOf,playerKey,position:own.at(-1).position,goalieRole});
 complete(t,own,relevant,{role,stat,line,opponent,asOf,playerKey,position:own.at(-1).position,goalieRole,gameDate,requestedVenue});
 t.conflictAnalysis=traitConflicts(t,line);
 t.researchSummary=traitSummary(t,{role,stat,line,opponent});
 if(t.status==='DESCRIPTIVE_PEER_MATCH'||t.status==='INSUFFICIENT_PEER_SAMPLE'){
  t.profile=profile(own.slice(-10),role);
  t.opponentEvidence=opponentEvidence(relevant,{role,position:own.at(-1).position,opponent,stat,line,asOf,playerKey,goalieRole});
  t.conflict=t.status==='DESCRIPTIVE_PEER_MATCH'&&t.opponentEvidence.average!==null&&(t.sample.average-line)*(t.opponentEvidence.average-line)<0;
 }
 }else t.researchSummary=traitSummary(t,{role,stat,line,opponent});
 if(roleContext){
  for(const m of [s,t]){m.roleContext=roleContext;m.researchSummary.roleContext=roleContext;if(blocked){m.researchSummary.status=roleContext.status;m.researchSummary.warnings.push(roleContext.status);}}
 }
 if(priorPeerArchive&&!blocked&&!(role==='GOALIE'&&goalieRole===null)){
  t.expandedPeerHistory=expandedPeerHistory(own,relevant,priorPeerArchive,{role,stat,line,asOf,playerKey,opponent,goalieRole});
  t.researchSummary.expandedPeerHistory=t.expandedPeerHistory;
  if(t.expandedPeerHistory.status==='DESCRIPTIVE_EXPANDED_PEER_MATCH'&&t.status!=='DESCRIPTIVE_PEER_MATCH'){
   t.nativeStatus=t.status;t.status='DESCRIPTIVE_EXPANDED_PEER_MATCH';
   t.researchSummary.status='DESCRIPTIVE_EXPANDED_PEER_RESEARCH_READY';
  }
 }
 const reliefEvidence=role==='GOALIE'&&goalieRole==='RELIEVER'?reliefBenchmark(stat,asOf):null;
 const personalRelief=reliefEvidence&&priorPeerArchive?reliefObservedHistory(deepOwn,priorPeerArchive,{playerKey,stat,line,asOf,opponent,latestTeam:latest.team}):null;
 if(personalRelief){
  d.extendedReliefHistory=personalRelief;
  d.researchSummary.extendedReliefHistory=personalRelief;
 }
 const references=[],ranges=[],missing=['FULL_HISTORY_COVERAGE','VERIFIED_GAME_CONTEXT','LINE_COMBINATIONS','SPECIAL_TEAMS_USAGE','CONFIRMED_GOALIE'],flags=[];
 if(role==='GOALIE'&&deepOwn.some(r=>r.goalieEventRecovery)){
  flags.push('NHL_GOALIE_SOURCE_SPECIFIC_EVENT_RECONCILIATION');
  d.goalieSourceReconciliation={status:'SOURCE_SPECIFIC_OBSERVED_HISTORY',marketSettlementVerified:false,records:deepOwn.filter(r=>r.goalieEventRecovery).map(r=>({gameId:r.gameId,date:r.date,goalieRole:r.goalieRole,stats:r.stats,...r.goalieEventRecovery}))};
 }
 const add=(method,label,value,kind='HISTORICAL')=>references.push({method,label,value,kind});
 if(d.alternateReferences.status==='OBSERVED_CONFLICT')flags.push('NHL_DEEP_DIVE_OBSERVED_CONFLICT');
 if(d.alternateReferences.status==='EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT')flags.push('NHL_DEEP_DIVE_EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT');
 if(d.roleScope.requestedRoleMatchesHistory===false)missing.push('REQUESTED_GOALIE_ROLE_DIFFERS_FROM_LATEST_HISTORY');
 if(blocked)missing.push(roleContext.status);
 if(reliefEvidence){
  missing.push('RELIEF_ENTRY_AND_WORKLOAD_UNVERIFIED','RELIEF_PROSPECTIVE_CALIBRATION_REQUIRED');
  if(reliefEvidence.status==='PERSONAL_RATE_NOT_IMPROVED')missing.push('RELIEF_INDIVIDUAL_RATE_NOT_IMPROVED');
 }
 if(d.status==='OBSERVED_HISTORY'){add('Deep Dive','Observed historical average',d.all.average);add('Deep Dive','Last ten observed average',d.recent.average);if(d.h2h.games>=5)add('Deep Dive','Observed opponent average',d.h2h.average);else missing.push('HEAD_TO_HEAD_SAMPLE');ranges.push({source:'Observed historical percentiles',kind:'OBSERVED',...d.range});}else missing.push('DEEP_DIVE_SAMPLE');
 if(personalRelief?.referenceEligible&&!blocked&&d.status!=='OBSERVED_HISTORY')add('Deep Dive','Observed cross-season relief average (historical appearances only)',personalRelief.combined.average);
 if(s.status==='HYPOTHETICAL_ICE_TIME'){for(const a of s.references)add('Scenarios',a.label,a.estimate,'CONDITIONAL');ranges.push({source:'Hypothetical ice time',kind:'CONDITIONAL',...s.range});}else missing.push('SCENARIO_SAMPLE_OR_ROLE');
 if(s.conditions){
  if(s.conditions.conflict)flags.push('NHL_SCENARIO_CONDITION_CONFLICT');
  for(const split of s.conditions.splits)if(split.status==='OBSERVED_CONDITION'){
   add('Scenarios','Historical condition: '+split.label,split.average);
   ranges.push({source:'Historical condition: '+split.label,kind:'OBSERVED',...split.range});
  }
 }
 if(t.opponentEvidence?.average!=null)add('Trait Match','Observed opponent position or role average',t.opponentEvidence.average);
 if(t.conflict)flags.push('NHL_TRAIT_OPPONENT_CONFLICT');
 if(t.status==='DESCRIPTIVE_PEER_MATCH')add('Trait Match','Observed comparable-player average',t.sample.average);
 if(t.expandedPeerHistory?.status==='DESCRIPTIVE_EXPANDED_PEER_MATCH')add('Trait Match','Prior-season expanded comparable-player average (source-common traits)',t.expandedPeerHistory.sample.production.mean);
 if(!['DESCRIPTIVE_PEER_MATCH','DESCRIPTIVE_EXPANDED_PEER_MATCH'].includes(t.status))missing.push('TRAIT_SAMPLE_OR_CONTEXT');
 return {...report({sport:'NHL',playerKey,stat:role+':'+stat,line,references,ranges,missing,flags}),role,goalieRole,asOf,opponent,...(d.goalieSourceReconciliation?{goalieSourceReconciliation:d.goalieSourceReconciliation}:{}),...(reliefEvidence?{reliefBenchmark:reliefEvidence}:{}),deepDive:d,scenarios:s,traitMatch:t,hockey:{...context(own,rows.filter(valid),{role,opponent,asOf}),...(roleContext?{roleContext}:{})},evidenceDependence:{independentMethods:false,combinedScore:null,groups:[{methods:['Deep Dive','Scenarios'],reason:'Shared player appearances'},{methods:['Trait Match'],reason:'Peer and opponent samples may overlap and use player profile'}]},limitations:['Observed appearances need not be contiguous.','Goalie roles are historical, not confirmed upcoming assignments.','Peer matching uses position, ice time and production-rate proxies, not verified tactical traits.','Conditional ice-time estimates are not calibrated forecasts.']};
}
module.exports={run,deepDive,scenarios,traitMatch,fields};

