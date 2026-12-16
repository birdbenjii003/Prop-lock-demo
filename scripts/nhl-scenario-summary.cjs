'use strict';
const {unified}=require('./nhl-scenario-unified.cjs');
const {playerImpact}=require('./nhl-scenario-player-impact.cjs');
const {scenarioLikelihood}=require('./nhl-scenario-likelihood.cjs');
// Summarize existing evidence; no recalculation, voting or live-context promotion.
function scenarioSummary(s,{stat,line,role,opponent}){
 const w=s.workloadSensitivity,e=s.environment,p=s.personnel,o=s.opponentEnvironment,j=s.interactions,c=s.conflictAnalysis,l=s.liveContext;
 const valid=Number.isFinite(line)&&line>=0;
 const warnings=new Set(c?.missing||[]);
 warnings.add('LIVE_SOURCE_NOT_AUTHENTICATED');
 warnings.add('PREDICTIVE_ADJUSTMENT_NOT_APPROVED');
 warnings.add('SHARED_HISTORICAL_EVIDENCE');
 if(s.status==='GOALIE_ROLE_REQUIRED')warnings.add('GOALIE_ROLE_REQUIRED');
 if(w?.roleBoundaryDetected)warnings.add('OBSERVED_ROLE_BOUNDARY');
 if(w?.status!=='HYPOTHETICAL_WORKLOAD_SCENARIOS')warnings.add('INSUFFICIENT_CURRENT_ROLE_WORKLOAD');
 if(c?.status==='OBSERVED_DISAGREEMENT'||c?.status==='CONDITIONAL_SENSITIVITY')warnings.add(c.status);
 if(!valid)warnings.add('LINE_UNAVAILABLE');
 if(s.gameScript){warnings.add('SCENARIO_FREQUENCIES_NOT_PREGAME_PROBABILITIES');warnings.add('OUTCOME_ENVIRONMENT_NOT_SCORE_STATE');for(const k of s.gameScript.missing??[])warnings.add(k);}
 if(s.redistribution)warnings.add('OBSERVED_OPPORTUNITY_SHARES_NOT_CAUSAL');
 if(s.personnelImpact){warnings.add('PERSONNEL_COAPPEARANCE_NOT_INJURY_EFFECT');for(const k of s.personnelImpact.missing??[])warnings.add(k);}
 if(s.gameEnvironment){warnings.add('GAME_ENVIRONMENT_DESCRIPTIVE_ONLY');for(const k of s.gameEnvironment.missing??[])warnings.add(k);}
 const fields=Object.fromEntries(Object.entries(l?.fields||{}).map(([k,v])=>[k,{status:v.status,reportedValue:v.status==='FRESH_UNAUTHENTICATED'?v.value:null,usableForAdjustment:false,source:v.source??null,observedAt:v.observedAt??null,ageMinutes:v.ageMinutes??null}]));
 for(const [k,v] of Object.entries(fields))if(v.status!=='FRESH_UNAUTHENTICATED')warnings.add('CONTEXT_'+k+':'+v.status);
 const summary={version:'nhl-scenario-summary-v1',status:s.status==='GOALIE_ROLE_REQUIRED'?'GOALIE_ROLE_REQUIRED':!valid?'LINE_UNAVAILABLE':w?.status==='HYPOTHETICAL_WORKLOAD_SCENARIOS'?'DESCRIPTIVE_SCENARIOS_READY':'INSUFFICIENT_CURRENT_ROLE',
 stat,line:valid?line:null,role,opponent:opponent??null,
 gameEnvironment:s.gameEnvironment??null,
 personnelImpact:s.personnelImpact??null,
 redistribution:s.redistribution??null,
 gameScript:s.gameScript??null,
 scenarioLikelihood:scenarioLikelihood(s.gameScript),
 playerImpact:playerImpact(s.gameScript),
 workload:{status:w?.status??'UNAVAILABLE',games:w?.games??0,cases:w?.cases??[],ratePerMinute:w?.ratePerMinute??null,upcomingUsageVerified:false},
 environment:{status:e?.status??'UNAVAILABLE',windowGames:e?.windowGames??0,coverage:e?.coverage??null,splits:e?.splits??[],contrasts:e?.contrasts??[],verifiedTeamRest:false},
 personnel:{status:p?.status??'UNAVAILABLE',teammates:p?.teammates??[],injuryStatus:'UNAVAILABLE',confirmedAbsences:[],upcomingLineupVerified:false},
 opponentEnvironment:{status:o?.status??'UNAVAILABLE',games:o?.games??0,rejectedGames:o?.rejectedGames??0,all:o?.all??null,recent:o?.recent??null,home:o?.home??null,away:o?.away??null},
 interactions:{status:j?.status??'UNAVAILABLE',windowGames:j?.windowGames??0,eligibleCases:(j?.cases??[]).filter(x=>x.status==='OBSERVED_JOINT_SAMPLE'),insufficientCases:(j?.cases??[]).filter(x=>x.status!=='OBSERVED_JOINT_SAMPLE').length},
 conflicts:{status:c?.status??'UNAVAILABLE',flags:c?.flags??[],observedReferences:(c?.refs??[]).filter(r=>r.kind==='OBSERVED'),hypotheticalReferences:(c?.refs??[]).filter(r=>r.kind==='HYPOTHETICAL')},
 ranges:{observedReferenceSpan:c?.observedSpan??null,hypotheticalReferenceSpan:c?.hypotheticalSpan??null,predictiveRange:null},
 liveContext:{status:l?.status??'CONTEXT_NOT_SUPPLIED',fields,sourceAuthenticated:false,upcomingVerified:false,adjustmentEnabled:false},
 warnings:[...warnings],productionEnabled:false,independentEvidence:false,adjustment:null,overProbability:null,underProbability:null};
 return {...summary,unifiedEvidence:unified(summary)};
}
module.exports={scenarioSummary};
