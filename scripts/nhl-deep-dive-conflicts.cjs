'use strict';
// References overlap; no voting, averaging, or inferred probabilities.
function conflicts({line,consistency:c,weighting:w,matchupHistory:m,usage:u,opportunity:o}){
 const validLine=Number.isFinite(line)&&line>=0;
 const refs=[],missing=[],flags=[];
 const side=v=>v>line?'ABOVE':v<line?'BELOW':'AT_LINE';
 function add(id,value,games,minimum,kind,reason){
  if(!Number.isFinite(value)||games<minimum){missing.push(id);return;}
  refs.push({id,value,games,kind,reason,side:validLine?side(value):null,dependency:'SHARED_PLAYER_HISTORY'});
 }
 const p=c.all.production,cur=c.currentRole.production,rec=c.recent.production;
 add('historicalMean',p.mean,p.n,5,'OBSERVED','All observed appearances');
 add('historicalMedian',p.median,p.n,5,'OBSERVED','Typical observed outcome');
 add('trimmedMean',p.trimmedMean,p.n,10,'OBSERVED','Reduces influence of extreme outcomes');
 add('currentRole',cur.mean,cur.n,5,'OBSERVED','Latest contiguous observed team and role');
 add('recentRole',rec.mean,rec.n,5,'OBSERVED','Latest up to ten current-role appearances');
 add('recencyWeighted',w.estimates.recencyWeighted,w.samples.currentRole,5,'EXPERIMENTAL','Provisional recency weighting');
 add('comparableWorkload',w.estimates.comparableWorkload,w.samples.comparableWorkload,5,'OBSERVED','Historical workload near recent usage');
 add('usageAdjusted',w.estimates.usageAdjusted,w.samples.recent5,5,'EXPERIMENTAL','Historical production rate at recent workload');
 add('opponentHistory',m.currentRoleMatchup.average,m.currentRoleMatchup.games,5,'OBSERVED','Same-role direct matchups');
 add('adaptiveOpponent',m.adaptive.estimate,m.currentRoleMatchup.games,1,'EXPERIMENTAL','Shrunk matchup estimate; sparse evidence possible');
 const byId=Object.fromEntries(refs.map(r=>[r.id,r]));
 function compare(a,b,code){const x=byId[a],y=byId[b];if(validLine&&x&&y&&((x.side==='ABOVE'&&y.side==='BELOW')||(x.side==='BELOW'&&y.side==='ABOVE')))flags.push({code,references:[a,b],experimental:x.kind==='EXPERIMENTAL'||y.kind==='EXPERIMENTAL'});}
 for(const [id,code] of [['historicalMedian','MEAN_MEDIAN'],['trimmedMean','MEAN_TRIMMED'],['currentRole','ROLE_SHIFT'],['recentRole','RECENT_HISTORY'],['recencyWeighted','RECENCY_WEIGHT'],['comparableWorkload','COMPARABLE_WORKLOAD'],['usageAdjusted','USAGE_ADJUSTED'],['opponentHistory','OPPONENT_HISTORY'],['adaptiveOpponent','ADAPTIVE_OPPONENT']])compare('historicalMean',id,code);
 const context=[];
 if(u.roleBoundaryDetected)context.push({code:'OBSERVED_ROLE_BOUNDARY'});
 if(['INCREASING','DECREASING'].includes(u.trend))context.push({code:'WORKLOAD_CHANGE',direction:u.trend,fraction:u.usageChange});
 if(u.recentRole.games>=5&&u.previousRole.games>=5){
  const d=u.recentRole.productionPer60-u.previousRole.productionPer60;
  if(Number.isFinite(d))context.push({code:'PRODUCTION_RATE_CHANGE',deltaPer60:d});
 }
 if(Number.isFinite(o.conversionChange))context.push({code:'OBSERVED_CONVERSION_CHANGE',delta:o.conversionChange});
 if(m.delta)context.push({code:'MATCHUP_WORKLOAD_AND_RATE',...m.delta});
 if(m.evidenceLevel==='LIMITED')context.push({code:'LIMITED_MATCHUP_HISTORY',games:m.currentRoleMatchup.games});
 const observed=refs.filter(r=>r.kind==='OBSERVED'),hasObserved=flags.some(f=>!f.experimental),status=!validLine?'LINE_UNAVAILABLE':observed.length<2?'INSUFFICIENT_EVIDENCE':hasObserved?'OBSERVED_CONFLICT':flags.length?'EXPERIMENTAL_DISAGREEMENT':'NO_DETECTED_CONFLICT';
 return {status,refs,flags,context,missing,referenceSpan:observed.length?{low:Math.min(...observed.map(r=>r.value)),high:Math.max(...observed.map(r=>r.value)),kind:'OBSERVED_REFERENCE_SPAN_NOT_PREDICTION_INTERVAL'}:null,independentEvidence:false,productionEnabled:false,probability:null,limitations:['References share historical observations; agreement does not establish confidence.','Context changes are descriptive, not causal.','No detected conflict does not imply accuracy.']};
}
module.exports={conflicts};
