'use strict';
// Compare like-unit references only; overlapping evidence is not independent.
function traitConflicts(t,line){
 const valid=Number.isFinite(line)&&line>=0,refs=[],flags=[],missing=[],context=[];
 const side=v=>!valid?null:Math.abs(v-line)<1e-9?'AT_LINE':v>line?'ABOVE':'BELOW';
 function add(id,value,s,kind,dependency){
  if(!Number.isFinite(value)||value<0||!s||s.appearances<15||s.players<5||s.games<5)return null;
  const r={id,value,appearances:s.appearances,players:s.players,games:s.games,kind,dependency,side:side(value)};refs.push(r);return r;
 }
 function compare(code,a,b){if(a&&b&&valid&&((a.side==='ABOVE'&&b.side==='BELOW')||(a.side==='BELOW'&&b.side==='ABOVE')))flags.push({code,references:[a.id,b.id]});}
 const o=t.opponentProfile,m=t.matchupTime,w=t.adaptiveWeighting,d=t.productionDrivers;
 const broad=add('opponentRole',o?.against?.production?.mean,o?.against,'OBSERVED','OPPONENT_APPEARANCES');
 const recent=add('opponentRecent',o?.recent?.production?.mean,o?.recent,'OBSERVED','OPPONENT_APPEARANCES');
 const other=add('otherOpponents',o?.other?.production?.mean,o?.other,'BASELINE','OTHER_OPPONENT_APPEARANCES');
 const matched=add('matchedOpponent',m?.sample?.production?.mean,m?.sample,'OBSERVED','MATCHED_APPEARANCES');
 const baseline=add('matchedPriorBaseline',m?.sample?.meanBaseline,m?.sample,'BASELINE','MATCHED_PRIOR_HISTORY');
 const full=add('fullProfile',m?.fullProfile?.production?.mean,m?.fullProfile,'OBSERVED','MATCHED_APPEARANCES');
 const partial=add('partialProfile',m?.partialProfile?.production?.mean,m?.partialProfile,'OBSERVED','MATCHED_APPEARANCES');
 compare('ROLE_VS_MATCHED',broad,matched);compare('RECENT_VS_ALL',recent,broad);compare('OPPONENT_VS_OTHER',broad,other);compare('MATCHED_VS_PRIOR',matched,baseline);compare('FULL_VS_PARTIAL',full,partial);
 const weighted=[];
 for(const [id,x] of Object.entries(w?.methods??{})){
  if(x?.status==='DESCRIPTIVE_WEIGHTED_REFERENCE'){
   const r=add('weight:'+id,x.mean,w.coverage,'EXPERIMENTAL_WEIGHTED','MATCHED_APPEARANCES');
   if(r){weighted.push(r);compare('WEIGHTED_VS_MATCHED',r,matched);}
  }else missing.push('WEIGHT_UNAVAILABLE:'+id);
 }
 for(let i=0;i<weighted.length;i++)for(let j=i+1;j<weighted.length;j++)compare('WEIGHTING_DISAGREEMENT',weighted[i],weighted[j]);
 const p=d?.production;
 if(p&&Number.isFinite(p.workloadDelta)&&Number.isFinite(p.rateDelta)&&p.workloadDelta*p.rateDelta<0)context.push('WORKLOAD_RATE_OPPOSITE_DIRECTIONS');
 if(d?.conversion?.appliesDirectlyToProp&&d.conversion.shotVolumeDelta*d.conversion.conversionDelta<0)context.push('SHOT_VOLUME_CONVERSION_OPPOSITE_DIRECTIONS');
 if(!broad)missing.push('OPPONENT_ROLE_SAMPLE');if(!matched)missing.push('MATCHED_SAMPLE');if(!full)missing.push('FULL_PROFILE_SAMPLE');if(!p)missing.push('PRODUCTION_DRIVERS');if(!weighted.length)missing.push('WEIGHTED_REFERENCES');
 missing.push('VERIFIED_TACTICAL_TRAITS','INDEPENDENT_PREDICTIVE_VALIDATION');
 const span=a=>a.length?{low:Math.min(...a.map(r=>r.value)),high:Math.max(...a.map(r=>r.value)),kind:'REFERENCE_SPAN_NOT_PREDICTION_INTERVAL'}:null;
 const observed=refs.filter(r=>r.kind==='OBSERVED');
 const disagreement=flags.some(f=>!f.code.startsWith('WEIGHT'));
 return {status:!valid?'LINE_UNAVAILABLE':disagreement?'OBSERVED_OR_BASELINE_DISAGREEMENT':flags.length?'WEIGHTING_DISAGREEMENT':context.length?'OPPOSING_PRODUCTION_DRIVERS':observed.length<2?'INSUFFICIENT_EVIDENCE':'NO_DETECTED_DISAGREEMENT',refs,flags,context,missing,observedSpan:span(observed),weightedSpan:span(weighted),productionEnabled:false,independentEvidence:false,probability:null,adjustment:null,limitations:['References overlap and cannot be treated as independent votes.','Baseline differences are not causal opponent effects.','No detected disagreement does not establish confidence.','Reference spans are not predictive intervals.']};
}
module.exports={traitConflicts};
