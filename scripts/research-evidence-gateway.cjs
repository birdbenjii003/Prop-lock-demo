'use strict';
// Read-only bridge over the existing engines. No provider calls, scores or forecasts.
const {nba,nfl}=require('./research-evidence-adapters.cjs');
const {combinedResearchReport}=require('./combined-research-context');
const SPORTS=Object.freeze(['NFL','NBA','MLB','NHL','NCAAB','NCAAF']);
const METHODS=Object.freeze({deepDive:'Deep Dive',scenarios:'Scenarios',traitMatch:'Trait Match'});
const PREFIX={NFL:/^id:00-\d+$/,NBA:/^nba:\d+$/,MLB:/^mlb:\d+$/,NHL:/^nhl:\d+$/,NCAAB:/^ncaab:espn:\d+$/,NCAAF:/^ncaaf:espn:\d+$/};
const signed=new Set(['Passing Yards','Rushing Yards','Longest Rush','Receiving Yards','Longest Reception','Interception Yards','Kick Return Yards','Longest Kick Return','Punt Return Yards','Longest Punt Return','Punt Yards','Longest Punt','Rushing + Receiving Yards']);
const disabled={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,adjustedRange:null,combinedScore:null};
const unavailable=(sport,reason)=>({sport:SPORTS.includes(sport)?sport:null,status:'UNAVAILABLE',reason,...disabled});
const nonempty=x=>typeof x==='string'&&Boolean(x.trim());
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const diagnostics=x=>Array.isArray(x)&&x.every(nonempty);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const relation=(value,line)=>value>line?'ABOVE':value<line?'BELOW':'EQUAL';
function adapt(input={}){
 if(!obj(input))return unavailable(null,'INVALID_INPUT');
 try{return adaptReport(input);}catch{return unavailable(input.sport,'MALFORMED_SOURCE_REPORT');}
}
function adaptReport({sport,source}){
 if(!SPORTS.includes(sport))return unavailable(sport,'UNSUPPORTED_SPORT');
 if(!obj(source))return unavailable(sport,'SOURCE_REPORT_REQUIRED');
 if(source.status==='UNAVAILABLE')return unavailable(sport,nonempty(source.reason)?source.reason:'SOURCE_UNAVAILABLE');
 if(source.sport!==undefined&&source.sport!==sport)return unavailable(sport,'SPORT_MISMATCH');
 let native,details,asOf=null,opponent=null;
 if(sport==='NFL'){
  if(!obj(source.deep)||!obj(source.scenarios)||!obj(source.trait))return unavailable(sport,'METHOD_DETAIL_REQUIRED');
  native=nfl(source,combinedResearchReport(source));
  details={deepDive:source.deep,scenarios:source.scenarios,traitMatch:source.trait};
  opponent=source.choice?.team??null;
 }else if(sport==='NBA'){
  native=nba(source);details=source;asOf=source.asOf;opponent=source.opponent??null;
 }else if(sport==='NCAAF'||sport==='NCAAB'){
  if(source.sport!==sport||source.method!=='all'||!obj(source.report))return unavailable(sport,'COMBINED_WORKSPACE_REQUIRED');
  details=source.report;asOf=source.asOf;opponent=source.opponent??null;
  for(const k of ['sport','playerKey','stat','line','asOf','opponent'])if(details[k]!==undefined&&details[k]!==source[k])return unavailable(sport,'WORKSPACE_SELECTION_MISMATCH');
  if(sport==='NCAAB')native=details;
  else{
   const ranges=[];
   if(details.observedRange!==null&&details.observedRange!==undefined)ranges.push({...details.observedRange,source:'Observed historical range',kind:'OBSERVED'});
   if(details.conditionalRange!==null&&details.conditionalRange!==undefined)ranges.push({...details.conditionalRange,source:'Conditional workload assumptions',kind:'CONDITIONAL'});
   native={...details,ranges,missing:details.gaps,playerKey:source.playerKey,stat:source.stat,line:source.line,sport};
  }
 }else{
  native=source;details=source;asOf=source.asOf;opponent=source.opponent??null;
  if(source.sport!==sport)return unavailable(sport,'SPORT_MISMATCH');
 }
 if(native.status==='UNAVAILABLE')return unavailable(sport,native.reason??'SOURCE_UNAVAILABLE');
 if(!['REPORTED_PLAYER_OUT','INSUFFICIENT_HISTORICAL_EVIDENCE','CONFLICTING_DESCRIPTIVE_EVIDENCE','PARTIAL_DESCRIPTIVE_EVIDENCE','DESCRIPTIVE_EVIDENCE'].includes(native.status))return unavailable(sport,'INVALID_SOURCE_STATUS');
 if(!PREFIX[sport].test(native.playerKey??'')||!nonempty(native.stat)||!Number.isFinite(native.line)||(sport!=='NCAAF'&&native.line<0))return unavailable(sport,'INVALID_SELECTION');
 if(sport!=='NFL'&&!day(asOf))return unavailable(sport,'INVALID_CUTOFF');
 if(opponent!==null&&!nonempty(opponent))return unavailable(sport,'INVALID_OPPONENT');
 for(const key of Object.keys(METHODS)){
  const d=details[key];if(!obj(d))return unavailable(sport,'METHOD_DETAIL_REQUIRED');
  for(const [k,v] of Object.entries({sport,playerKey:native.playerKey,stat:native.stat,line:native.line,asOf,opponent})){
   // MLB/NHL expose raw stat within sport-specific role scope, not the combined key.
   if(k==='stat'&&['MLB','NHL'].includes(sport))continue;
   // Legacy NFL Trait Match opponent is a statistical summary, not a team identifier.
   if(sport==='NFL'&&key==='traitMatch'&&k==='opponent')continue;
   if(d[k]!==undefined&&d[k]!==v)return unavailable(sport,'METHOD_SELECTION_MISMATCH');
  }
 }
 if(!Array.isArray(native.references)||!Array.isArray(native.ranges)||!diagnostics(native.missing)||!diagnostics(native.flags))return unavailable(sport,'INVALID_EVIDENCE');
 const canSign=sport==='NCAAF'&&signed.has(native.stat),validValue=v=>Number.isFinite(v)&&(canSign||v>=0);
 const keys=new Set(),references=[],ranges=[];
 for(const r of native.references){
  if(!obj(r)||!Object.values(METHODS).includes(r.method)||!nonempty(r.label)||!validValue(r.value)||!['HISTORICAL','CONDITIONAL'].includes(r.kind))return unavailable(sport,'INVALID_REFERENCE');
  const k=JSON.stringify([r.method,r.kind,r.label]);if(keys.has(k))return unavailable(sport,'DUPLICATE_REFERENCE');keys.add(k);
  const side=relation(r.value,native.line);if(r.relation!==undefined&&r.relation!==side)return unavailable(sport,'REFERENCE_LINE_MISMATCH');
  references.push({method:r.method,label:r.label,value:r.value,kind:r.kind,relation:side});
 }
 for(const r of native.ranges){
  if(!obj(r)||!nonempty(r.source)||!validValue(r.low)||!validValue(r.high)||r.low>r.high||!['OBSERVED','CONDITIONAL','HISTORICAL_INTERVAL'].includes(r.kind))return unavailable(sport,'INVALID_RANGE');
  ranges.push({source:r.source,kind:r.kind,low:r.low,high:r.high});
 }
 const historical=references.filter(r=>r.kind==='HISTORICAL'),conditional=references.filter(r=>r.kind==='CONDITIONAL');
 const flags=new Set(native.flags),missing=new Set(native.missing);
 const methods=Object.fromEntries(Object.entries(METHODS).map(([key,label])=>{
  const availableReferences=references.filter(r=>r.method===label);
  if(!availableReferences.length)missing.add('MISSING_METHOD_REFERENCE:'+label);
  return [key,{sourceStatus:nonempty(details[key].status)?details[key].status:'STATUS_NOT_EXPOSED',references:availableReferences}];
 }));
 if(native.status==='REPORTED_PLAYER_OUT'&&conditional.length)return unavailable(sport,'UNSAFE_ABSENCE_EVIDENCE');
 const status=native.status==='REPORTED_PLAYER_OUT'?native.status:!historical.length?'INSUFFICIENT_HISTORICAL_EVIDENCE':flags.size?'CONFLICTING_DESCRIPTIVE_EVIDENCE':missing.size?'PARTIAL_DESCRIPTIVE_EVIDENCE':'DESCRIPTIVE_EVIDENCE';
 return {contract:'prop-lock-research-report-v1',sport,playerKey:native.playerKey,stat:native.stat,line:native.line,asOf,opponent,role:source.role??null,contextAligned:sport==='NFL'?source.contextAligned===true:null,status,sourceStatus:source.status,references,historicalReferences:historical,conditionalReferences:conditional,ranges,methods,flags:[...flags],missing:[...missing],evidenceDependence:{independentMethods:false,combinedScore:null},marketLineVerified:false,calibrationVerified:false,...disabled};
}
module.exports={adapt,SPORTS,METHODS};
