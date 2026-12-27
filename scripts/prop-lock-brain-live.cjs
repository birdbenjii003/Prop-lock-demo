'use strict';
// Unauthenticated, caller-supplied pregame snapshots. No network, forecast or automatic adjustments.
const {SPORTS}=require('./research-evidence-gateway.cjs');
const {MAX_CANDIDATES,validateRoleScope,selectedRoleScope}=require('./prop-lock-brain-scan.cjs');
const {alignNflWeek}=require('./prop-lock-nfl-week-bridge.cjs');
const CONTRACT='prop-lock-live-intake-v1';
const disabled={marketLineVerified:false,liveFeedConnected:false,currentRosterVerified:false,contextVerified:false,calibrationVerified:false,projection_enabled:false,combinedScore:null,overProbability:null,underProbability:null};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,allowed)=>obj(v)&&Object.keys(v).every(k=>allowed.includes(k));
const word=v=>typeof v==='string'&&v.length>0&&v.length<=100&&v.trim()===v;
const playerPatterns={NFL:/^id:00-\d+$/,NBA:/^nba:\d+$/,MLB:/^mlb:\d+$/,NHL:/^nhl:\d+$/,NCAAB:/^ncaab:espn:\d+$/,NCAAF:/^ncaaf:espn:\d+$/};
const timestamp=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v))return null;
 const n=Date.parse(v);if(!Number.isFinite(n))return null;
 return new Date(n).toISOString()===v.replace(/Z$/,v.includes('.')?'Z':'.000Z')?n:null;
};
const fail=reason=>({contract:CONTRACT,status:'UNAVAILABLE',reason,rows:[],researches:[],...disabled});
// Freshness is a review window measured at the declared snapshot time, not source authenticity.
const windows={market:15,event:360,availability:30,lineup:15,weather:60};
function timing(observedAt,now,minutes){
 const t=timestamp(observedAt);
 if(t===null)return 'INVALID_TIMESTAMP';
 if(t>now)return 'FUTURE_OBSERVATION';
 if(now-t>minutes*60000)return 'STALE_OBSERVATION';
 return null;
}
function checkEvent(e,now){
 if(!keys(e,['sport','eventId','teams','startsAt','observedAt','source'])||!SPORTS.includes(e.sport)||!word(e.eventId)||!word(e.source)||
  !Array.isArray(e.teams)||e.teams.length!==2||!e.teams.every(word)||new Set(e.teams).size!==2)return 'INVALID_EVENT';
 const start=timestamp(e.startsAt);
 if(start===null)return 'INVALID_START_TIMESTAMP';
 if(start<=now)return 'EVENT_NOT_PREGAME';
 return timing(e.observedAt,now,windows.event);
}
function checkMarket(m,e,now){
 if(!keys(m,['sport','eventId','playerKey','stat','line','role','team','opponent','observedAt','source','pitchingRole','goalieRole'])||
 !SPORTS.includes(m.sport)||!word(m.eventId)||!word(m.playerKey)||!playerPatterns[m.sport].test(m.playerKey)||!word(m.stat)||!word(m.source)||!Number.isFinite(m.line)||(m.sport!=='NCAAF'&&m.line<0)||
 !word(m.team)||!word(m.opponent)||m.team===m.opponent||
 (m.sport==='MLB'?!['BATTER','PITCHER'].includes(m.role):m.sport==='NHL'?!['SKATER','GOALIE'].includes(m.role):m.role!=null))return 'INVALID_MARKET';
 const roleError=validateRoleScope(m);if(roleError)return roleError;
 if(m.sport!==e.sport||m.eventId!==e.eventId||!e.teams.includes(m.team)||!e.teams.includes(m.opponent))return 'MARKET_EVENT_MISMATCH';
 return timing(m.observedAt,now,windows.market);
}
function contextRecord(c,m,now){
 if(!keys(c,['type','sport','eventId','playerKey','observedAt','source','value'])||!['availability','lineup','weather'].includes(c.type)||!word(c.source))return {type:null,status:'WITHHELD',reason:'INVALID_CONTEXT'};
 const base={type:c.type,status:'WITHHELD'};
 if(c.sport!==m.sport||c.eventId!==m.eventId||(c.type==='weather'?c.playerKey!=null:c.playerKey!==m.playerKey))return {...base,reason:'CONTEXT_IDENTITY_MISMATCH'};
 const reason=timing(c.observedAt,now,windows[c.type]);if(reason)return {...base,reason};
 const v=c.value;
 const valid=c.type==='availability'?keys(v,['status'])&&['active','questionable','doubtful','out','limited','unknown'].includes(v.status):
 c.type==='lineup'?keys(v,['status'])&&['starter','reserve','inactive','unknown'].includes(v.status):
 keys(v,['temperatureF','windMph','venue'])&&['indoor','outdoor','unknown'].includes(v.venue)&&
 (v.temperatureF==null||Number.isFinite(v.temperatureF)&&v.temperatureF>=-100&&v.temperatureF<=150)&&
 (v.windMph==null||Number.isFinite(v.windMph)&&v.windMph>=0&&v.windMph<=200);
 if(!valid)return {...base,reason:'INVALID_CONTEXT_VALUE'};
 if(c.type==='weather'?v.venue==='unknown'&&v.temperatureF==null&&v.windMph==null:v.status==='unknown')return {...base,reason:'CONTEXT_VALUE_UNKNOWN'};
 return {type:c.type,status:'FRESH_SUPPLIED_UNVERIFIED',source:c.source,observedAt:c.observedAt,value:{...v},verified:false,automaticAdjustment:null};
}
function researchSlate(brain,input){
 if(!keys(input,['snapshotAt','nflThrough','entries','nflSchedule','nflCompletedSchedule','nflCalendar'])||!Array.isArray(input.entries)||!input.entries.length||input.entries.length>MAX_CANDIDATES)return fail('INVALID_SLATE');
 const now=timestamp(input.snapshotAt);if(now===null||now<Date.UTC(1990,0,2))return fail('INVALID_SNAPSHOT_TIMESTAMP');
 if(input.entries.some(e=>!obj(e)||!word(e.id))||new Set(input.entries.map(e=>e.id)).size!==input.entries.length)return fail('INVALID_OR_DUPLICATE_ENTRY_ID');
 // Date-only sources lack validated timezones/kickoff timestamps. Exclude the
 // UTC snapshot date AND preceding UTC date as a conservative replay boundary.
 const asOf=new Date(now-86400000).toISOString().slice(0,10);
 const rows=[],candidates=[];
 for(const entry of input.entries){
  const base={id:entry.id,marketLineVerified:false,contextVerified:false,researchIndex:null};
  if(!keys(entry,['id','event','market','context'])||(entry.context!==undefined&&(!Array.isArray(entry.context)||entry.context.length>3))){rows.push({...base,status:'WITHHELD',reason:'INVALID_ENTRY'});continue;}
  const reason=checkEvent(entry.event,now)||checkMarket(entry.market,entry.event,now);
  if(reason){rows.push({...base,status:'WITHHELD',reason});continue;}
  const m=entry.market,context=(entry.context??[]).map(c=>contextRecord(c,m,now));
  const duplicates=new Set(context.filter((c,i)=>c.type&&context.findIndex(x=>x.type===c.type)!==i).map(c=>c.type));
  const evidence=context.map(c=>duplicates.has(c.type)?{type:c.type,status:'WITHHELD',reason:'DUPLICATE_CONTEXT_TYPE'}:c);
  const gaps=['availability','lineup','weather'].filter(type=>!evidence.some(c=>c.type===type&&c.status==='FRESH_SUPPLIED_UNVERIFIED'));
  rows.push({...base,status:'FRESH_SUPPLIED_UNVERIFIED',event:{...entry.event,teams:[...entry.event.teams]},market:{...m},context:evidence,contextGaps:gaps,reportedOutUnverified:evidence.some(c=>c.type==='availability'&&c.value?.status==='out'),automaticAdjustment:null});
  if(m.sport==='NFL'){
   const alignment=alignNflWeek(entry.event,input.nflThrough,input.nflSchedule,input.nflCompletedSchedule,input.snapshotAt,input.nflCalendar);
   rows.at(-1).nflAlignment=alignment;
   if(alignment.status!=='ALIGNED_SUPPLIED_UNVERIFIED'){rows.at(-1).researchStatus='UNAVAILABLE';rows.at(-1).researchReason=alignment.reason;continue;}
  }
  candidates.push({id:entry.id,sport:m.sport,playerKey:m.playerKey,stat:m.stat,line:m.line,role:m.role??null,opponent:m.opponent,...selectedRoleScope(m)});
 }
 let scan=null;
 if(candidates.length){
  // NFL candidates have passed the supplied schedule alignment gate.
  scan=brain.scan({asOf,nflThrough:input.nflThrough,candidates});
  for(const row of rows){if(row.status!=='FRESH_SUPPLIED_UNVERIFIED'||row.market.sport==='NFL'&&row.nflAlignment?.status!=='ALIGNED_SUPPLIED_UNVERIFIED')continue;const r=scan.rows.find(x=>x.id===row.id);row.researchIndex=r?.researchIndex??null;row.researchStatus=r?.status??'UNAVAILABLE';row.researchReason=r?.reason??scan.reason??null;}
 }
 return {contract:CONTRACT,status:rows.some(r=>r.status==='FRESH_SUPPLIED_UNVERIFIED')?'SLATE_PREPARED_UNVERIFIED':'NO_ACCEPTED_MARKETS',snapshotAt:input.snapshotAt,asOf,nflThrough:input.nflThrough??null,nflCutoffVerified:false,rows,researches:scan?.researches??[],counts:{submitted:rows.length,accepted:rows.filter(r=>r.status==='FRESH_SUPPLIED_UNVERIFIED').length,withheld:rows.filter(r=>r.status==='WITHHELD').length,researchEligible:candidates.length},freshnessWindowsMinutes:{...windows},...disabled};
}
module.exports={researchSlate};

