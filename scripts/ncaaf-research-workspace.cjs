'use strict';
const {createDeepDive}=require('./ncaaf-deep-dive.cjs');
const {createScenarios}=require('./ncaaf-scenarios.cjs');
const {createTraitMatch}=require('./ncaaf-trait-match.cjs');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const {defensiveUsage}=require('./ncaaf-defensive-usage-context.cjs');
const METHOD_LABELS={deepDive:'Deep Dive',scenarios:'Scenarios',traitMatch:'Trait Match'};
const safe={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,adjustedRange:null};
const fail=reason=>({sport:'NCAAF',status:'UNAVAILABLE',reason,...safe});
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const relation=(v,line)=>v>line?'ABOVE':v<line?'BELOW':'EQUAL';
function references(method,detail,line){
 const make=(label,value,kind)=>({method:METHOD_LABELS[method],label,value,kind,relation:relation(value,line)});
 if(method==='deepDive')return detail.references.map(r=>make(r.id,r.value,'HISTORICAL'));
 if(method==='scenarios')return detail.workload.references.map(r=>make(r.label,r.estimate,'CONDITIONAL'));
 if(method==='traitMatch'&&Number.isFinite(detail.peerSample.average))return [make('Observed comparable opposing player appearances',detail.peerSample.average,'HISTORICAL')];
 return [];
}
function combined(d,s,t){
 const refs=[...references('deepDive',d,d.line),...references('scenarios',s,d.line),...references('traitMatch',t,d.line)],historical=refs.filter(r=>r.kind==='HISTORICAL'),conditional=refs.filter(r=>r.kind==='CONDITIONAL'),flags=[],gaps=['BOUNDED_HISTORY','UNVERIFIED_MARKET_LINE','LIVE_CONTEXT_UNAVAILABLE','UNVERIFIED_PARTICIPATION','INDEPENDENT_CALIBRATION_DEFERRED'];
 const straddles=a=>a.some(r=>r.relation==='ABOVE')&&a.some(r=>r.relation==='BELOW');
 if(straddles(historical))flags.push('HISTORICAL_REFERENCES_STRADDLE_LINE');if(straddles(conditional))flags.push('CONDITIONAL_REFERENCES_STRADDLE_LINE');
 if(historical.some(r=>r.relation==='ABOVE')&&conditional.some(r=>r.relation==='BELOW')||historical.some(r=>r.relation==='BELOW')&&conditional.some(r=>r.relation==='ABOVE'))flags.push('HISTORICAL_CONDITIONAL_DISAGREEMENT');
 if(d.defensiveUsage?.individualSnapStatus)gaps.push(d.defensiveUsage.individualSnapStatus);if(d.currentTeam.average===null)gaps.push('CURRENT_TEAM_STAT_SAMPLE');if(!d.headToHead||d.headToHead.average===null)gaps.push('DIRECT_OPPONENT_SAMPLE');if(!conditional.length)gaps.push('CONDITIONAL_WORKLOAD_SAMPLE');if(t.peerSample.average===null)gaps.push('COMPARABLE_PLAYER_SAMPLE');if(!t.reliability.sourceReady)gaps.push('CORRELATED_SOURCE_TEAM_SAMPLE');if(!t.reliability.relativeReady)gaps.push('RELATIVE_OPPONENT_SAMPLE');
 return {status:!historical.length?'INSUFFICIENT_HISTORICAL_EVIDENCE':flags.length?'CONFLICTING_DESCRIPTIVE_EVIDENCE':'PARTIAL_DESCRIPTIVE_EVIDENCE',references:refs,historicalReferences:historical,conditionalReferences:conditional,flags,gaps,observedRange:d.observedRange,referenceSpan:d.referenceSpan,conditionalRange:s.workload.range,evidenceDependence:{independentMethods:false,combinedScore:null},automaticAdjustment:null,...safe};
}
function createWorkspace({rows,games=[],sourceEvidence=new Map(),defensiveRoleEvidence=null,schoolSnapEvidence=null}={}){
 const d=createDeepDive(rows);const validation=d.run({});if(validation.reason!=='INVALID_INPUT'||!Array.isArray(games)||!(sourceEvidence instanceof Map))return {search:()=>fail(validation.reason==='INVALID_INPUT'?'INVALID_CONTEXT':validation.reason),run:()=>fail(validation.reason==='INVALID_INPUT'?'INVALID_CONTEXT':validation.reason)};
 const s=createScenarios(rows),t=createTraitMatch(rows,games,sourceEvidence),byPlayer=new Map();
 for(const r of rows){const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}for(const a of byPlayer.values())a.sort(order);
 function search(input={}){
  if(!input||typeof input!=='object')return fail('INVALID_SEARCH');const {query,asOf,limit=25}=input;
  if(typeof query!=='string'||!query.trim()||query.length>100||!day(asOf)||!Number.isInteger(limit)||limit<1||limit>100)return fail('INVALID_SEARCH');
  const needle=query.trim().toLowerCase(),exact=/^(?:ncaaf:espn:)?[1-9]\d*$/.test(needle),matches=[];
  const exactKey=needle.startsWith('ncaaf:espn:')?needle:'ncaaf:espn:'+needle;
  const candidates=exact?(byPlayer.has(exactKey)?[[exactKey,byPlayer.get(exactKey)]]:[]):byPlayer;
  for(const [playerKey,a] of candidates){const prior=a.filter(r=>r.date<asOf);if(!prior.length)continue;const last=prior.at(-1),name=typeof last.name==='string'?last.name:null;
   const isExact=playerKey===needle||last.playerId===needle;if(exact?!isExact:!name?.toLowerCase().includes(needle))continue;
   let i=prior.length-1;while(i>0&&prior[i-1].team===last.team)i--;const teams=new Set(prior.filter(r=>r.date===last.date).map(r=>r.team)),counts={};
   for(const r of prior.slice(i))for(const k of Object.keys(r.stats))counts[k]=(counts[k]??0)+1;
   matches.push({playerKey,name,latestObservedTeam:teams.size===1?last.team:null,latestAppearanceDate:last.date,historicalAppearances:prior.length,currentTeamStatCounts:teams.size===1?counts:null,observedOpponents:[...new Set(prior.map(r=>r.opponent))].sort(),verifiedCurrentRoster:false});
  }
  matches.sort((a,b)=>(a.name??'').localeCompare(b.name??'')||a.playerKey.localeCompare(b.playerKey));
  return {sport:'NCAAF',status:'HISTORICAL_PLAYER_SEARCH',asOf,totalMatches:matches.length,players:matches.slice(0,limit),supportedStats:STATS,coverage:'BOUNDED_ACCEPTED_HISTORY_ONLY',...safe};
 }
 function withDefensiveUsage(detail){if(detail.status==='UNAVAILABLE')return detail;const prior=(byPlayer.get(detail.playerKey)??[]).filter(r=>r.date<detail.asOf);let i=prior.length-1;while(i>0&&prior[i-1].team===detail.historicalTeam)i--;const ctx=defensiveUsage(prior.slice(i),detail.stat,detail.asOf,defensiveRoleEvidence,sourceEvidence,schoolSnapEvidence);return ctx?{...detail,defensiveUsage:ctx}:detail;}
 function deepDive(request){return withDefensiveUsage(d.run(request));}
 function run(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))return fail('INVALID_INPUT');const {method='all',...request}=input;
  if(method!=='all'&&!Object.hasOwn(METHOD_LABELS,method))return fail('INVALID_METHOD');
  const engines={deepDive:{run:deepDive},scenarios:{run:request=>withDefensiveUsage(s.run(request))},traitMatch:{run:request=>withDefensiveUsage(t.run(request))}};
  const base=x=>({sport:'NCAAF',playerKey:x.playerKey,stat:x.stat,line:x.line,asOf:x.asOf,opponent:x.opponent,historicalTeam:x.historicalTeam,method,coverage:'BOUNDED_ACCEPTED_HISTORY_ONLY',marketLineVerified:false,calibrationVerified:false,...safe});
  if(method!=='all'){const detail=engines[method].run(request);if(detail.status==='UNAVAILABLE')return fail(detail.reason);return {...base(detail),status:detail.status,detail,references:references(method,detail,detail.line)};}
  const a=deepDive(request);if(a.status==='UNAVAILABLE')return fail(a.reason);const b=engines.scenarios.run(request);if(b.status==='UNAVAILABLE')return fail(b.reason);const c=engines.traitMatch.run(request);if(c.status==='UNAVAILABLE')return fail(c.reason);
  const report=combined(a,b,c);return {...base(a),status:report.status,report:{...report,deepDive:a,scenarios:b,traitMatch:c}};
 }
 return {search,run};
}
if(require.main===module){try{const input=JSON.parse(process.argv[2]??'null');if(!input||!['search','research'].includes(input.action))throw Error('Expected JSON action search or research');const {action,...params}=input,cache=require('./ncaaf-usage-archive.cjs').loadResearchArchive(),w=createWorkspace(cache),out=action==='search'?w.search(params):w.run(params);console.log(JSON.stringify(out,null,2));if(out.status==='UNAVAILABLE')process.exitCode=1;}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={createWorkspace,METHOD_LABELS,references};

