'use strict';
// Private, offline evidence commitment. A local digest is not a trusted timestamp,
// sportsbook authentication, verified settlement or calibrated prediction.
const {createHash}=require('node:crypto');
const {SPORTS,METHODS}=require('./research-evidence-gateway.cjs');
const {validResultValue}=require('./prop-lock-ncaaf-result-evidence.cjs');
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,settlementVerified:false,independentTimestampVerified:false,identityMappingVerified:false};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const word=x=>typeof x==='string'&&x.length>0&&x.length<=200&&x===x.trim();
const date=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x))return NaN;const n=Date.parse(x);return Number.isFinite(n)&&new Date(n).toISOString()===x.replace(/Z$/,x.includes('.')?'Z':'.000Z')?n:NaN;};
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const validTime=x=>Number.isFinite(date(x));
const canonical=x=>Array.isArray(x)?x.map(canonical):obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const digest=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const fail=reason=>({status:'UNAVAILABLE',reason,...flags});
const matchKey=m=>JSON.stringify([m.sport,m.eventId,m.playerKey,m.stat,m.role??null,m.team,m.opponent]);
const lineKey=m=>JSON.stringify([matchKey(m),m.line,m.source]);
const side=(value,line)=>value>line?'ABOVE':value<line?'BELOW':'EQUAL';
function capture(brain,input,{clock=()=>new Date().toISOString(),revision}={}){
 if(!/^[a-f0-9]{40}$/.test(revision??'')||!validTime(input?.snapshotAt)||!Array.isArray(input?.entries))return fail('INVALID_CAPTURE_INPUT');
 const before=date(clock()),snapshot=date(input.snapshotAt);
 if(!Number.isFinite(before)||before<snapshot||before-snapshot>60000)return fail('CAPTURE_SNAPSHOT_STALE_OR_FUTURE');
 const slate=brain.researchSlate(input),capturedAt=clock(),after=date(capturedAt);
 if(!Number.isFinite(after)||after<before||after-snapshot>60000)return fail('CAPTURE_CLOCK_OR_DURATION_INVALID');
 if(slate?.contract!=='prop-lock-live-intake-v1'||slate.status!=='SLATE_PREPARED_UNVERIFIED'||!Array.isArray(slate.rows)||slate.rows.length!==input.entries.length)return fail('NO_ACCEPTED_PREGAME_SLATE');
 const rows=[],seen=new Set(),eventVersions=new Map();
 for(const row of slate.rows)if(row.status==='FRESH_SUPPLIED_UNVERIFIED'){const e=row.event,k=JSON.stringify([e.sport,e.eventId]),v=JSON.stringify([date(e.startsAt),[...e.teams].sort()]);if(eventVersions.has(k)&&eventVersions.get(k)!==v)return fail('CONFLICTING_EVENT_IDENTITY');eventVersions.set(k,v);}
 for(const row of slate.rows){
  const base={id:row.id,status:'WITHHELD',reason:row.reason??null};
  if(row.status!=='FRESH_SUPPLIED_UNVERIFIED'){rows.push(base);continue;}
  const {event,market}=row;
  if(date(event.startsAt)<=after||after-date(market.observedAt)>15*60000||after-date(event.observedAt)>360*60000){rows.push({...base,reason:'PREGAME_EVIDENCE_EXPIRED_DURING_CAPTURE'});continue;}
  const key=lineKey(market);
  if(seen.has(key)){rows.push({...base,reason:'DUPLICATE_MARKET_CAPTURE'});continue;}seen.add(key);
  const research=slate.researches[row.researchIndex]?.result,report=research?.report;
  const aligned=report?.contract==='prop-lock-research-report-v1'&&report.sport===market.sport&&report.playerKey===market.playerKey&&report.stat===(['MLB','NHL'].includes(market.sport)?market.role+':'+market.stat:market.stat)&&report.line===market.line&&report.opponent===market.opponent&&(report.role??null)===(market.role??null)&&(market.sport==='NFL'?row.nflAlignment?.status==='ALIGNED_SUPPLIED_UNVERIFIED':report.asOf===slate.asOf);
  const references=aligned&&Array.isArray(report.references)?report.references.map(r=>({method:r.method,label:r.label,kind:r.kind,value:r.value})):null;
  const usable=references!==null&&references.every(r=>Object.values(METHODS).includes(r.method)&&word(r.label)&&['HISTORICAL','CONDITIONAL'].includes(r.kind)&&finite(r.value));
  rows.push({id:row.id,status:'CAPTURED_UNVERIFIED',reason:null,event:{...event},market:{...market,role:market.role??null},context:row.context,contextGaps:row.contextGaps,researchStatus:usable?research.status:'RESEARCH_UNAVAILABLE_OR_MISMATCHED',researchReason:row.researchReason??null,references:usable?references:[],researchDigest:usable?digest(report):null});
 }
 if(!rows.some(r=>r.status==='CAPTURED_UNVERIFIED'))return fail('NO_CAPTURED_MARKETS');
 const record={contract:'prop-lock-pregame-commitment-v1',revision,capturedAt,snapshotAt:input.snapshotAt,asOf:slate.asOf,nflThrough:slate.nflThrough,rows,...flags};
 // Clone so mutating supplied input after capture cannot silently change the commitment.
 const committed=JSON.parse(JSON.stringify(record)),sha256=digest(committed);
 return {status:'CAPTURED_UNVERIFIED',record:committed,receipt:{sha256,capturedAt},...flags};
}
function grade(record,receipt,outcomes,{clock=()=>new Date().toISOString()}={}){
 const now=date(clock());
 if(!Number.isFinite(now)||record?.contract!=='prop-lock-pregame-commitment-v1'||!Array.isArray(record.rows)||record.rows.length<1||record.rows.length>50||!validTime(record.capturedAt)||!validTime(receipt?.recordedAt)||!/^[a-f0-9]{64}$/.test(receipt?.sha256??'')||receipt.sha256!==digest(record)||date(receipt.recordedAt)<date(record.capturedAt)||date(receipt.recordedAt)>now)return fail('COMMITMENT_OR_RECEIPT_INVALID');
 if(record.rows.some(r=>!obj(r)||!word(r.id)||!['CAPTURED_UNVERIFIED','WITHHELD'].includes(r.status)||r.status==='CAPTURED_UNVERIFIED'&&(!obj(r.market)||!obj(r.event)||!finite(r.market.line)||!Array.isArray(r.references)||r.references.some(ref=>!obj(ref)||!finite(ref.value)))))return fail('COMMITMENT_SCHEMA_INVALID');
 if(!Array.isArray(outcomes)||outcomes.length>200)return fail('INVALID_OUTCOME_BATCH');
 const index=new Map();
 for(const o of outcomes){
  if(!obj(o)||!SPORTS.includes(o.sport)||!['eventId','playerKey','stat','team','opponent'].every(k=>word(o[k])))continue;
  const k=matchKey(o);if(!index.has(k))index.set(k,[]);index.get(k).push(o);
 }
 const rows=record.rows.map(r=>{
  const hold=reason=>({id:r.id,status:'WITHHELD',reason,comparison:null});
  if(r.status!=='CAPTURED_UNVERIFIED')return hold(r.reason??'CAPTURE_WITHHELD');
  if(!obj(r.market)||!obj(r.event)||!validTime(r.event.startsAt)||date(record.capturedAt)>=date(r.event.startsAt)||date(receipt.recordedAt)>=date(r.event.startsAt))return hold('RECEIPT_NOT_PREGAME');
  const options=index.get(matchKey(r.market))??[];
  if(options.length!==1)return hold(options.length?'AMBIGUOUS_OUTCOME':'MATCHED_OUTCOME_MISSING');
  const o=options[0];
  if(o.eventStatus!=='FINAL'||date(o.startsAt)!==date(r.event.startsAt)||!validTime(o.completedAt)||!validTime(o.observedAt)||date(o.completedAt)<=date(r.event.startsAt)||date(o.observedAt)<date(o.completedAt)||date(o.observedAt)>now)return hold('FINAL_TIMING_UNVERIFIED');
  if(o.participation!=='PLAYED'||!validResultValue(o.sport,o.stat,o.value)||!word(o.source)||o.source===r.market.source)return hold('PARTICIPATION_STAT_OR_SOURCE_UNVERIFIED');
  // Negative counts are never valid; signed yards are an explicitly limited scope.
  if(o.value<0&&(!['NFL','NCAAF'].includes(o.sport)||!['Passing Yards','Rushing Yards','Receiving Yards','Longest Rush','Longest Reception','Interception Yards','Kick Return Yards','Longest Kick Return','Punt Return Yards','Longest Punt Return','Punt Yards','Longest Punt','Rushing + Receiving Yards'].includes(o.stat)))return hold('INVALID_STAT_VALUE');
  return {id:r.id,status:'DESCRIPTIVE_COMPARISON_UNVERIFIED',reason:null,comparison:side(o.value,r.market.line),actual:o.value,line:r.market.line,resultSource:o.source,referenceErrors:r.references.map(ref=>({...ref,absoluteError:Math.abs(o.value-ref.value)}))};
 });
 return {contract:'prop-lock-pregame-replay-v1',status:rows.some(r=>r.comparison)?'DESCRIPTIVE_COMPARISONS_UNVERIFIED':'NO_COMPARABLE_OUTCOMES',commitment:receipt.sha256,rows,counts:{submitted:rows.length,compared:rows.filter(r=>r.comparison!==null).length,withheld:rows.filter(r=>r.comparison===null).length},...flags};
}
module.exports={capture,grade,digest};
