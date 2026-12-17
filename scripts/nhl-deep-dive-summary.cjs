'use strict';
const {relation}=require('./nhl-deep-dive-ranges.cjs');
// Deterministic report, no new data access or predictive claims.
function summarize(d,{stat,line,opponent}){
 const c=d.consistency,u=d.usage,m=d.matchupHistory,o=d.opportunity,f=d.conflictAnalysis;
 const validLine=Number.isFinite(line)&&line>=0;
 const history=(s)=>({games:s.production.n,average:s.production.mean,median:s.production.median,trimmedMean:s.production.trimmedMean,standardDeviation:s.production.sd,zeroGames:s.zeroGames,lineComparison:s.lineComparison});
 const warnings=['HISTORICAL_SAMPLE_NOT_FULL_SEASON_VERIFIED','UPCOMING_USAGE_UNCONFIRMED','PREDICTIVE_RANGE_NOT_APPROVED','SHARED_HISTORICAL_EVIDENCE'];
 if(d.all.games<5)warnings.push('INSUFFICIENT_HISTORY');
 if(c.currentRole.production.n<5)warnings.push('INSUFFICIENT_CURRENT_ROLE');
 if(!validLine)warnings.push('LINE_UNAVAILABLE');
 if(opponent==null)warnings.push('OPPONENT_UNAVAILABLE');
 else if(m.evidenceLevel!=='MEETS_DESCRIPTIVE_GATE')warnings.push('LIMITED_OR_UNAVAILABLE_MATCHUP');
 if(o.quality.status==='UNAVAILABLE')warnings.push('DIRECT_OPPORTUNITY_QUALITY_UNAVAILABLE');
 if(f.status==='OBSERVED_CONFLICT'||f.status==='EXPERIMENTAL_DISAGREEMENT')warnings.push(f.status);
 if(d.alternateReferences?.status==='OBSERVED_CONFLICT')warnings.push('ALTERNATE_OBSERVED_CONFLICT');
 if(d.alternateReferences?.status==='EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT')warnings.push('ALTERNATE_EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT');
 if(d.roleScope?.requestedRoleMatchesHistory===false)warnings.push('REQUESTED_GOALIE_ROLE_DIFFERS_FROM_LATEST_HISTORY');
 const observedRange=d.range?{...d.range,kind:'OBSERVED_HISTORICAL_RANGE',lineRelation:relation(d.range,line)}:null;
 const referenceSpan=f.referenceSpan?{...f.referenceSpan,lineRelation:relation(f.referenceSpan,line)}:null;
 return {version:'nhl-deep-dive-summary-v1',status:d.all.games<5?'INSUFFICIENT_HISTORY':!validLine?'LINE_UNAVAILABLE':'DESCRIPTIVE_RESEARCH_READY',stat,line:validLine?line:null,opponent:opponent==null?null:String(opponent),
 history:{all:history(c.all),currentRole:history(c.currentRole),recentCurrentRole:history(c.recent),venue:validLine?d.venue:null},
 usage:{currentRole:u.currentRole,recent:u.recentRole,previous:u.previousRole,trend:u.trend,change:u.usageChange,roleBoundaryDetected:u.roleBoundaryDetected},
 roleScope:d.roleScope??null,
 advancedUsage:d.advancedUsage??null,
 opponentAdjustment:d.opponentAdjustment??null,
 lineConsistency:d.lineConsistency??null,
 alternateReferences:d.alternateReferences??null,
 adaptiveUsageWeighting:d.adaptiveUsageWeighting??null,
 opportunityVolume:d.opportunityVolume??null,
 opportunity:{role:o.role,current:o.current,recent:o.recent,previous:o.previous,conversionChange:o.conversionChange,quality:o.quality},
 matchup:{status:m.status,evidenceLevel:m.evidenceLevel,allRoles:m.allRoleHistory,currentRole:m.currentRoleMatchup,otherOpponents:opponent==null?null:m.currentRoleOtherOpponents,comparableWorkload:m.comparableWorkload,delta:m.delta,adaptive:m.adaptive},
 conflicts:{status:f.status,flags:f.flags,context:f.context,missing:f.missing},
 estimates:{observed:f.refs.filter(r=>r.kind==='OBSERVED'),experimental:f.refs.filter(r=>r.kind==='EXPERIMENTAL')},
 ranges:{observedRange,referenceSpan,predictiveRange:null,predictiveStatus:'NOT_APPROVED',calibrationEvidence:{status:'EXPLORATORY_OFFLINE_COMPARISON_ONLY',targetCoverage:.8,independentValidation:false,selectedMethod:null,marketLinesVerified:false},exploratoryMethods:['fixed','volatility','volatilityAndUncertainty']},
 warnings,productionEnabled:false,overProbability:null,underProbability:null,independentEvidence:false};
}
module.exports={summarize};
