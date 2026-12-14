'use strict';
// Inventory every available single-axis contrast, including weak and neutral results.
// Ranking is descriptive only and does not select a predictive model.
function discoverPatterns(t,{line}={}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false};
 const patterns=[],seen=new Set(),sources=['calendarTraits','environmentalTraits'];
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 for(const source of sources)for(const scope of ['player','ownTeam','opponent']){
  const group=t?.[source]?.[scope];
  for(const r of group?.traits??[]){
   const id=[source,scope,r.axis,r.level].join(':');
   if(seen.has(id))throw Error('Duplicate trait candidate');
   seen.add(id);
   const m=r.matched,o=r.other;
   const ready=finite(r.delta)&&finite(m?.production?.mean)&&finite(o?.production?.mean);
   const lineReady=finite(line)&&line>=0;
   const side=v=>!lineReady||!finite(v)?null:v>line?'ABOVE':v<line?'BELOW':'AT_LINE';
   const count=z=>z?.appearances??0;
   const rate=z=>z?.lineComparison&&count(z)>0?z.lineComparison.above/count(z):null;
   const mr=ready?rate(m):null,or=ready?rate(o):null;
   const a=side(m?.production?.mean),b=side(o?.production?.mean);
   patterns.push({id,source,scope,axis:r.axis,level:r.level,status:ready?'EXPLORATORY_OBSERVATION':'INSUFFICIENT_EVIDENCE',direction:ready?r.delta>1e-9?'HIGHER':r.delta< -1e-9?'LOWER':'NEUTRAL':'UNCONFIRMED',delta:ready?r.delta:null,percentDifference:ready&&finite(r.percentDifference)?r.percentDifference:null,matchedMean:ready?m.production.mean:null,comparisonMean:ready?o.production.mean:null,matchedAppearances:count(m),comparisonAppearances:count(o),matchedGames:m?.games??0,comparisonGames:o?.games??0,matchedPlayers:m?.players??0,comparisonPlayers:o?.players??0,unknownAppearances:r.unknownAppearances??0,aboveLineRateDelta:finite(mr)&&finite(or)?mr-or:null,lineConflict:ready&&((a==='ABOVE'&&b==='BELOW')||(a==='BELOW'&&b==='ABOVE')),applies:r.appliesToRequestedDate??r.appliesToRequestedVenue??null,reliability:'NOT_INDEPENDENTLY_VALIDATED',dependencyGroup:scope+':SHARED_APPEARANCES'});
  }
 }
 patterns.sort((a,b)=>a.id.localeCompare(b.id));
 const observed=patterns.filter(r=>r.status==='EXPLORATORY_OBSERVATION');
 const ranked=direction=>observed.filter(r=>r.direction===direction).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.id.localeCompare(b.id)).map(r=>r.id);
 const missing=[...new Set(sources.flatMap(k=>t?.[k]?.missing??[]))].sort();
 return {...base,status:patterns.length?'EXPLORATORY_PATTERN_INVENTORY':'NO_TRAIT_CANDIDATES',searchFamily:'AVAILABLE_SINGLE_AXIS_TRAITS',counts:{tested:patterns.length,observed:observed.length,insufficient:patterns.length-observed.length,higher:observed.filter(r=>r.direction==='HIGHER').length,lower:observed.filter(r=>r.direction==='LOWER').length,neutral:observed.filter(r=>r.direction==='NEUTRAL').length},patterns,ranked:{higher:ranked('HIGHER'),lower:ranked('LOWER'),neutral:ranked('NEUTRAL')},missing,limitations:['Search is bounded to available calendar and environmental axes; additional dimensions and combined conditions require later phases.','Opposite levels and related axes may use identical observations; ranks are not independent evidence.','Ranking by absolute production difference is descriptive, not confidence or probability.','No significance claims, multiple-testing adjustment, or independent holdout validation yet.']};
}
module.exports={discoverPatterns};
