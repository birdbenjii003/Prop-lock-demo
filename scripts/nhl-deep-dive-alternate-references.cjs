'use strict';
function alternateReferences(d,{line}={}){
 const base={version:'nhl-alternate-references-v1',productionEnabled:false,independentEvidence:false,projection:null,probability:null,selectedModel:null};
 if(!Number.isFinite(line)||line<0)return {...base,status:'LINE_UNAVAILABLE',baseline:null,references:[],conflicts:[],context:[],missing:[],referenceSpan:null,alternatives:[]};
 const references=[],missing=[],context=[],z=x=>x===0?0:x;
 const add=(id,value,kind,source,sample,reason)=>{
  if(!Number.isFinite(value)||value<0){missing.push(id);return;}
  references.push({id,value,kind,source,sample,reason,side:value>line?'ABOVE':value<line?'BELOW':'AT_LINE',margin:z(value-line)});
 };
 const c=d.lineConsistency??{},a=d.adaptiveUsageWeighting??{},o=d.opponentAdjustment;
 const observed=(id,s,reason)=>add(id,s?.status==='OBSERVED'?s.mean:null,'OBSERVED','PLAYER_HISTORY',s?.games??0,reason);
 observed('currentRole',c.current,'Current contiguous team and role');
 observed('allHistory',c.all,'All observed appearances');
 observed('recent5',c.recent5,'Latest five current-role appearances');
 observed('recent10',c.recent10,'Latest ten current-role appearances');
 observed('directOpponent',c.opponent,'Current-role direct opponent history');
 observed('comparableWorkload',c.workloadBands?.find(b=>b.id==='COMPARABLE'),'Historical ice time near recent workload');
 add('median',c.current?.status==='OBSERVED'?c.current.median:null,'OBSERVED','PLAYER_HISTORY',c.current?.games??0,'Typical current-role production');
 for(const id of ['adaptiveRecency','adaptiveWorkload','adaptiveUsageRate'])add(id,a.estimates?.[id],'EXPERIMENTAL','PLAYER_HISTORY',a.evidence?.currentGames??0,'Unpromoted adaptive weighting reference');
 for(const kind of ['direct','peer']){
  const x=o?.[kind];
  if(x?.status==='OBSERVED_CONTRAST'&&x.delta&&Number.isFinite(o.baseline?.production)&&Number.isFinite(x.delta.productionDelta)){
   context.push({code:kind==='direct'?'DIRECT_OPPONENT_CONTRAST':'PEER_OPPONENT_CONTRAST',sample:x.appearances,players:x.players,games:x.games,delta:x.delta});
   add(kind+'OpponentConditional',Math.max(0,o.baseline.production+x.delta.productionDelta),'CONDITIONAL','OPPONENT_CONTRAST',x.appearances,'Hypothetical recent baseline plus historical contrast; not a validated forecast');
  }else missing.push(kind+'OpponentConditional');
 }
 if(c.recentChange)context.push({code:'RECENT_LINE_CHANGE',...c.recentChange});
 if(a.evidence&&Number.isFinite(a.evidence.usageChange))context.push({code:'USAGE_CHANGE',fraction:a.evidence.usageChange});
 const conflicts=[];
 for(let i=0;i<references.length;i++)for(let j=i+1;j<references.length;j++){
  const x=references[i],y=references[j];
  if(!((x.side==='ABOVE'&&y.side==='BELOW')||(x.side==='BELOW'&&y.side==='ABOVE')))continue;
  conflicts.push({references:[x.id,y.id],kind:x.kind==='OBSERVED'&&y.kind==='OBSERVED'?'OBSERVED':'EXPERIMENTAL_OR_CONDITIONAL',gap:Math.abs(x.value-y.value)});
 }
 const baseline=references.find(r=>r.id==='currentRole')??null,observedRefs=references.filter(r=>r.kind==='OBSERVED');
 const alternatives=baseline&&baseline.side!=='AT_LINE'?references.filter(r=>r.id!==baseline.id&&r.side!==baseline.side&&r.side!=='AT_LINE'&&baseline.side!=='AT_LINE'):references.filter(r=>conflicts.some(c=>c.references.includes(r.id)));
 const status=observedRefs.length<2?'INSUFFICIENT_OBSERVED_EVIDENCE':conflicts.some(c=>c.kind==='OBSERVED')?'OBSERVED_CONFLICT':conflicts.length?'EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT':'NO_DETECTED_CONFLICT';
 return {...base,status,baseline,references,conflicts,context,missing,alternatives,referenceSpan:observedRefs.length?{low:Math.min(...observedRefs.map(r=>r.value)),high:Math.max(...observedRefs.map(r=>r.value)),kind:'OBSERVED_REFERENCE_SPAN_NOT_PREDICTION_INTERVAL'}:null,limitations:['All references may overlap; no voting or averaging.','Opponent conditional references are hypothetical and not approved adjustments.','Agreement does not imply confidence; no prediction or probability is supplied.']};
}
module.exports={alternateReferences};
