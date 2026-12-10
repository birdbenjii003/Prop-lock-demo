'use strict';
(function(root){
const methods=['Deep Dive','Scenarios','Trait Match'];
function report({sport,playerKey,stat,line,references=[],ranges=[],missing=[],flags=[]}={}){
 const disabled={projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null};
 const fail=reason=>({status:'UNAVAILABLE',reason,...disabled});
 if(typeof sport!=='string'||!sport.trim()||typeof playerKey!=='string'||!playerKey.trim()||typeof stat!=='string'||!stat.trim()||!Number.isFinite(line)||line<0||![references,ranges,missing,flags].every(Array.isArray))return fail('INVALID_CONTRACT');
 const refs=[],bands=[],keys=new Set();
 for(const r of references){
  if(!methods.includes(r?.method)||typeof r.label!=='string'||!r.label.trim()||!Number.isFinite(r.value)||r.value<0||!['HISTORICAL','CONDITIONAL'].includes(r.kind))return fail('INVALID_REFERENCE');
  const key=JSON.stringify([r.method,r.kind,r.label]);if(keys.has(key))return fail('DUPLICATE_REFERENCE');keys.add(key);
  refs.push({method:r.method,label:r.label,value:r.value,kind:r.kind,relation:r.value>line?'ABOVE':r.value<line?'BELOW':'EQUAL'});
 }
 for(const r of ranges){
  if(typeof r?.source!=='string'||!r.source.trim()||!Number.isFinite(r.low)||!Number.isFinite(r.high)||r.low<0||r.low>r.high||!['OBSERVED','CONDITIONAL','HISTORICAL_INTERVAL'].includes(r.kind))return fail('INVALID_RANGE');
  bands.push({source:r.source,kind:r.kind,low:r.low,high:r.high});
 }
 if([...missing,...flags].some(x=>typeof x!=='string'||!x.trim()))return fail('INVALID_DIAGNOSTIC');
 const conflicts=new Set(flags),gaps=new Set(missing);
 const historical=refs.filter(r=>r.kind==='HISTORICAL'),conditional=refs.filter(r=>r.kind==='CONDITIONAL');
 const straddles=a=>a.some(r=>r.relation==='ABOVE')&&a.some(r=>r.relation==='BELOW');
 if(straddles(historical))conflicts.add('HISTORICAL_REFERENCES_STRADDLE_LINE');
 if(straddles(conditional))conflicts.add('CONDITIONAL_REFERENCES_STRADDLE_LINE');
 if(historical.some(r=>r.relation==='ABOVE')&&conditional.some(r=>r.relation==='BELOW')||historical.some(r=>r.relation==='BELOW')&&conditional.some(r=>r.relation==='ABOVE'))conflicts.add('HISTORICAL_CONDITIONAL_DISAGREEMENT');
 for(const method of methods)if(!refs.some(r=>r.method===method))gaps.add('MISSING_METHOD_REFERENCE:'+method);
 return {status:!historical.length?'INSUFFICIENT_HISTORICAL_EVIDENCE':conflicts.size?'CONFLICTING_DESCRIPTIVE_EVIDENCE':gaps.size?'PARTIAL_DESCRIPTIVE_EVIDENCE':'DESCRIPTIVE_EVIDENCE',sport,playerKey,stat,line,references:refs,ranges:bands,flags:[...conflicts],missing:[...gaps],...disabled};
}
if(typeof module!=='undefined')module.exports={report};else root.researchEvidenceCore={report};
})(typeof window!=='undefined'?window:null);
