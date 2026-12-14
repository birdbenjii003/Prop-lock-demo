'use strict';
// Compact report of existing evidence, without re-running matching or selecting a prediction.
function traitSummary(t,{role,stat,line,opponent}){
 const p=t.detailedProfile,o=t.opponentProfile,c=t.comparablePlayers,m=t.matchupTime,d=t.productionDrivers,w=t.adaptiveWeighting,f=t.conflictAnalysis;
 const valid=Number.isFinite(line)&&line>=0;
 const foundation=t.opponentFoundation??null;
 const warnings=new Set([...(p?.missing??[]),...(f?.missing??[]),'SHARED_HISTORICAL_EVIDENCE','PREDICTIVE_ADJUSTMENT_NOT_APPROVED','UPCOMING_ROLE_UNVERIFIED','VERIFIED_TACTICAL_TRAITS']);
 if(!valid)warnings.add('LINE_UNAVAILABLE');
 if(t.reliability)warnings.add('MULTIPLE_COMPARISONS_UNCONTROLLED');
 if(t.lifecycle)warnings.add('TRAIT_LIFECYCLE_EXPLORATORY');
 if(t.resistance)warnings.add('RESISTANCE_CLASSIFICATION_EXPLORATORY');
 if(t.combinedTraits)warnings.add('COMBINED_PATTERNS_EXPLORATORY');
 if(t.patternDiscovery)warnings.add('DISCOVERED_PATTERNS_NOT_VALIDATED');
 if(t.environmentalTraits){warnings.add('ENVIRONMENTAL_PATTERNS_EXPLORATORY');for(const k of t.environmentalTraits.missing??[])warnings.add(k);}
 if(t.calendarTraits){warnings.add('CALENDAR_PATTERNS_EXPLORATORY');for(const k of t.calendarTraits.missing??[])warnings.add(k);}
 if(t.competitionAdjusted&&t.competitionAdjusted.status!=='DESCRIPTIVE_COMPETITION_ADJUSTED')warnings.add('COMPETITION_EVIDENCE_LIMITED');
 if(t.similarOpponents&&t.similarOpponents.status!=='DESCRIPTIVE_SIMILAR_OPPONENT_HISTORY')warnings.add('SIMILAR_OPPONENT_HISTORY_LIMITED');
 if(foundation&&foundation.status!=='OPPONENT_EVIDENCE_AVAILABLE')warnings.add('MANDATORY_OPPONENT_EVIDENCE_LIMITED');
 if(p?.roleBoundaryDetected)warnings.add('OBSERVED_ROLE_BOUNDARY');
 if(p?.status!=='DESCRIPTIVE_TRAIT_PROFILE')warnings.add('PLAYER_PROFILE_UNAVAILABLE');
 if(o?.status!=='DESCRIPTIVE_OPPONENT_PROFILE')warnings.add('OPPONENT_PROFILE_UNAVAILABLE');
 if(c?.status!=='DESCRIPTIVE_COMPARABLE_POOL')warnings.add('LIMITED_COMPARABLE_POOL');
 if(m?.status!=='DESCRIPTIVE_MATCHUP_TIME_SAMPLE')warnings.add('LIMITED_MATCHUP_SAMPLE');
 if(!d?.conversion)warnings.add('CONVERSION_EVIDENCE_UNAVAILABLE');
 if(f?.flags?.length)warnings.add('CONFLICTING_REFERENCES');
 if(f?.context?.length)warnings.add('OPPOSING_PRODUCTION_DRIVERS');
 const window=x=>x?{games:x.games,status:x.status,minutes:x.minutes,production:x.production?.[stat]??null,per60:x.ratesPer60?.[stat]??null,efficiency:x.efficiency,powerPlay:x.powerPlay}:null;
 const peers=c?.peers??[],matches=m?.matches??[];
 const ready=p?.status==='DESCRIPTIVE_TRAIT_PROFILE'&&m?.status==='DESCRIPTIVE_MATCHUP_TIME_SAMPLE';
 return {version:'nhl-trait-summary-v1',status:!valid?'LINE_UNAVAILABLE':t.status==='GOALIE_ROLE_REQUIRED'?'GOALIE_ROLE_REQUIRED':!opponent?'OPPONENT_UNAVAILABLE':ready?'DESCRIPTIVE_TRAIT_RESEARCH_READY':p?.status==='DESCRIPTIVE_TRAIT_PROFILE'?'LIMITED_MATCHUP_EVIDENCE':'INSUFFICIENT_PLAYER_TRAITS',
 role,stat,line:valid?line:null,opponent:opponent??null,
 opponentFoundation:foundation,
 similarOpponents:t.similarOpponents??null,
 competitionAdjusted:t.competitionAdjusted??null,
 calendarTraits:t.calendarTraits??null,
 environmentalTraits:t.environmentalTraits??null,
 patternDiscovery:t.patternDiscovery??null,
 combinedTraits:t.combinedTraits??null,
 resistance:t.resistance??null,
 lifecycle:t.lifecycle??null,
 reliability:t.reliability??null,
 opponentEvidenceStatus:foundation?.status??'NOT_EVALUATED',
 evidenceTier:!foundation?'NOT_EVALUATED':foundation.status==='OPPONENT_EVIDENCE_AVAILABLE'?(ready?'DIRECT_MATCHUP_AND_OPPONENT':'OPPONENT_ROLE_ONLY'):foundation.status==='TEAM_CONTEXT_ONLY'?'TEAM_CONTEXT_ONLY':'INSUFFICIENT_OPPONENT_EVIDENCE',
 player:{status:p?.status??'UNAVAILABLE',team:p?.team??null,position:p?.position??null,goalieRole:p?.goalieRole??null,roleBoundaryDetected:p?.roleBoundaryDetected??false,current:window(p?.current),recent:window(p?.recent),previous:window(p?.previous),verifiedTacticalTraits:false},
 opponentProfile:{status:o?.status??'UNAVAILABLE',against:o?.against??null,other:o?.other??null,recent:o?.recent??null,venue:o?.venue??null,contrast:o?.contrast??null},
 comparablePool:{status:c?.status??'UNAVAILABLE',eligiblePlayers:c?.eligiblePlayers??0,matchedPlayers:peers.length,fullProfiles:peers.filter(r=>r.evidenceLevel==='ALL_SELECTED_METRICS').length,partialProfiles:peers.filter(r=>r.evidenceLevel==='PARTIAL_PROFILE').length,examples:peers.slice(0,5),exampleLimit:5},
 historicalMatchup:{status:m?.status??'UNAVAILABLE',evaluated:m?.evaluated??0,eligible:m?.eligible??0,matchedAppearances:matches.length,diagnostics:m?.diagnostics??null,broader:m?.broader?{kind:m.broader.kind,additionalSample:m.broader.additionalSample,combinedSample:m.broader.combinedSample,productionEnabled:false}:null,sample:m?.sample??null,fullProfile:m?.fullProfile??null,partialProfile:m?.partialProfile??null},
 drivers:{status:d?.status??'UNAVAILABLE',coverage:d?.coverage??null,production:d?.production??null,conversionCoverage:d?.conversionCoverage??null,conversion:d?.conversion??null,causalEffectVerified:false},
 weighting:{status:w?.status??'UNAVAILABLE',coverage:w?.coverage??null,methods:w?.methods??null,parameters:w?.parameters??null,validatedWeights:false,selectedMethod:null},
 conflicts:{status:f?.status??'UNAVAILABLE',flags:f?.flags??[],context:f?.context??[],observedReferences:(f?.refs??[]).filter(r=>r.kind==='OBSERVED'),baselineReferences:(f?.refs??[]).filter(r=>r.kind==='BASELINE'),weightedReferences:(f?.refs??[]).filter(r=>r.kind==='EXPERIMENTAL_WEIGHTED')},
 ranges:{observedReferenceSpan:f?.observedSpan??null,weightedReferenceSpan:f?.weightedSpan??null,predictiveRange:null},
 warnings:[...warnings],limitations:['Comparable examples are capped at five; full evidence remains in method details.','Current comparable pool is not the historical matchup-time sample.','Historical frequencies and reference spans are not calibrated forecasts.','No verified tactical effects or independent votes.'],
 productionEnabled:false,independentEvidence:false,adjustment:null,overProbability:null,underProbability:null};
}
module.exports={traitSummary};
