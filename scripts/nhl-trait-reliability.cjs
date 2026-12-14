'use strict';
// Descriptive reliability screen, not a significance test. No independent forecast claims.
function reliability(t){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false,multipleTestingControlled:false};
 const candidates=[];
 for(const p of t.patternDiscovery?.patterns??[])candidates.push({id:p.id,scope:p.scope,traitId:p.axis+':'+p.level,delta:p.delta,baseline:p.comparisonMean,games:[p.matchedGames,p.comparisonGames],players:[p.matchedPlayers,p.comparisonPlayers],appearances:[p.matchedAppearances,p.comparisonAppearances],unknown:p.unknownAppearances,hitRateDelta:p.aboveLineRateDelta});
 for(const scope of ['player','ownTeam','opponent'])for(const p of t.combinedTraits?.[scope]?.traits??[])candidates.push({id:'combinedTraits:'+scope+':'+p.id,scope,traitId:p.id,delta:p.delta,baseline:p.comparison?.production?.mean??null,games:[p.cells.both.games,p.comparison.games],players:[p.cells.both.players,p.comparison.players],appearances:[p.cells.both.appearances,p.comparison.appearances],unknown:p.unknownAppearances,hitRateDelta:p.cells.both.lineComparison&&p.comparison.lineComparison?p.cells.both.lineComparison.above/p.cells.both.appearances-p.comparison.lineComparison.above/p.comparison.appearances:null});
 const finite=x=>typeof x==='number'&&Number.isFinite(x);
 const sign=x=>x>1e-9?1:x< -1e-9?-1:0;
 const results=candidates.map(p=>{
  const lifecycle=t.lifecycle?.[p.scope]?.traits?.find(r=>r.id===p.traitId);
  const enough=finite(p.delta)&&finite(p.baseline)&&p.games.every(n=>n>=5)&&(p.scope==='player'||(p.players.every(n=>n>=5)&&p.appearances.every(n=>n>=15)));
  const threshold=enough?Math.max(.25,.1*p.baseline):null;
  const material=enough&&Math.abs(p.delta)>threshold;
  const depth=enough&&p.games.every(n=>n>=10)&&(p.scope==='player'||p.appearances.every(n=>n>=30));
  const chronological=finite(lifecycle?.earlier?.delta)&&finite(lifecycle?.later?.delta);
  const consistent=Boolean(chronological&&sign(lifecycle.earlier.delta)===sign(p.delta)&&sign(lifecycle.later.delta)===sign(p.delta)&&material&&Math.abs(lifecycle.earlier.delta)>threshold&&Math.abs(lifecycle.later.delta)>threshold);
  const conflict=Boolean(enough&&finite(p.hitRateDelta)&&sign(p.delta)*sign(p.hitRateDelta)<0);
  const total=p.appearances.reduce((s,n)=>s+n,0)+(p.unknown??0);
  const coverage=total>0?p.appearances.reduce((s,n)=>s+n,0)/total:null;
  const flags=['MULTIPLE_COMPARISONS_UNCONTROLLED','SHARED_HISTORICAL_EVIDENCE','NO_INDEPENDENT_HOLDOUT'];
  if(!chronological)flags.push('TEMPORAL_REPLICATION_UNAVAILABLE');
  if(conflict)flags.push('MEAN_HIT_RATE_DIRECTION_CONFLICT');
  if(coverage!==null&&coverage<.8)flags.push('LOW_METADATA_COVERAGE');
  if(lifecycle?.classification==='REVERSING'||lifecycle?.classification==='NO_LONGER_OBSERVED')flags.push('UNSTABLE_TRAIT');
  const classification=!enough?'INSUFFICIENT':!material?'NO_MATERIAL_EFFECT':conflict||flags.includes('UNSTABLE_TRAIT')?'CONFLICTING_OR_UNSTABLE':depth&&consistent&&coverage>=.8?'REPEATED_DESCRIPTIVE_SUPPORT':'EXPLORATORY_ONLY';
  return {...p,classification,threshold,coverage,chronological,consistent,conflict,lifecycle:lifecycle?.classification??'NOT_MONITORED',flags,pValue:null,adjustedPValue:null,predictiveWeight:null};
 }).sort((a,b)=>a.id.localeCompare(b.id));
 if(new Set(results.map(r=>r.id)).size!==results.length)throw Error('Duplicate reliability candidate');
 const counts={};for(const r of results)counts[r.classification]=(counts[r.classification]??0)+1;
 return {...base,status:results.length?'DESCRIPTIVE_RELIABILITY_SCREEN':'NO_CANDIDATES',tested:results.length,counts,results,limitations:['Provisional materiality and sample-depth thresholds are not calibrated.','Chronological replication uses disjoint historical windows, but those windows also contribute to discovery.','Multiple comparisons are counted and flagged; no valid adjusted significance test is claimed.','No candidate can receive predictive weight until independent validation.']};
}
module.exports={reliability};
