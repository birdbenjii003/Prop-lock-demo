'use strict';
// Retained final-stat adapters. Archive observations alone are not timestamped
// pregame commitments, independent identity bindings, or sportsbook settlements.
const {normalize,nflRows}=require('./prop-lock-multisport-calibration.cjs');
const {nbaHistoryFoundation,NBA_STATS}=require('./nba-history-foundation');
const {volumeFor}=require('./ncaaf-deep-dive.cjs');
const {digest,grade}=require('./prop-lock-pregame-replay.cjs');
const scopes={NFL:['REPOSITORY_NFLVERSE_ARCHIVE'],NBA:['SPORTSDATAVERSE_ESPN_NBA_PRIVATE','RETAINED_NORMALIZED_NBA_ROWS'],MLB:['RETROSHEET_2026_CHADWICK_REGISTER','RETAINED_MLB_BOX_SCORES'],NHL:['RETAINED_NHL_SCHEDULE_AND_BOX_SCORES'],NCAAB:['RETAINED_NCAAB_PRIOR','RETAINED_NCAAB_CURRENT'],NCAAF:['RETAINED_NCAAF_FINAL_SUMMARIES']};
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,settlementVerified:false,identityMappingVerified:false,independentTimestampVerified:false};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.length>0&&x.length<=200&&x===x.trim();
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const time=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x.replace(/Z$/,x.includes('.')?'Z':'.000Z');
const hold=reason=>({status:'WITHHELD',reason,...flags});
const player=(sport,r)=>sport==='NBA'?'nba:'+r.playerId:r.playerKey;
const role=(sport,r)=>['MLB','NHL'].includes(sport)?r.role:null;
const nativeGame=(sport,r)=>sport==='NFL'?String(r.season*100+r.week)+':'+[r.team,r.opp].sort().join(':'):r.gameId;
function makeIndex(sport,archive){
 if(!scopes[sport]?.includes(archive?.source)||!Array.isArray(archive?.data?.rows)||archive.data.rows.length>300000)throw Error('ARCHIVE_SCOPE_INVALID');
 const index=new Map();
 for(const r of archive.data.rows){if(!obj(r))continue;const k=JSON.stringify([nativeGame(sport,r),player(sport,r),role(sport,r)]);if(!index.has(k))index.set(k,[]);index.get(k).push(r);}
 function resolve(q){
  if(!obj(q)||!['nativeGameId','playerKey','stat','team','opponent'].every(k=>text(q[k]))||q.team===q.opponent||(['MLB','NHL'].includes(sport)?!text(q.role):q.role!=null))return hold('INVALID_NATIVE_SELECTION');
  const rows=index.get(JSON.stringify([q.nativeGameId,q.playerKey,q.role??null]))??[];
  if(rows.length!==1)return hold(rows.length?'AMBIGUOUS_RETAINED_APPEARANCE':'RETAINED_APPEARANCE_MISSING');
  const r=rows[0];
  if(r.team!==q.team||(r.opp??r.opponent)!==q.opponent)return hold('RETAINED_TEAM_OR_OPPONENT_CONFLICT');
  if(sport==='NFL'){
   if(!Number.isSafeInteger(q.season)||!Number.isSafeInteger(q.week)||q.season!==r.season||q.week!==r.week)return hold('RETAINED_NFL_WEEK_CONFLICT');
  }else if(!day(q.date)||q.date!==r.date)return hold('RETAINED_DATE_CONFLICT');
  let value;
  try{
   if(sport==='NBA'){
    const f=nbaHistoryFoundation([r]);if(f.acceptedGames!==1||!Object.hasOwn(NBA_STATS,q.stat))return hold('INVALID_OR_UNPLAYED_RETAINED_STAT');
    value=NBA_STATS[q.stat](r);
   }else{
    const n=normalize(sport,{rows:[r]});
    const a=n.rows.filter(x=>x.stat===q.stat&&(['MLB','NHL'].includes(sport)?x.role.split(':')[0]===q.role:true));
    if(a.length!==1)return hold('INVALID_OR_UNPLAYED_RETAINED_STAT');
    value=a[0].value;
    // College football has no snap participation. A positive recorded opportunity
    // is necessary; an absent or zero count alone is not participation.
    if(sport==='NCAAF'){
     const units=volumeFor(q.stat);
     if(!r.completed||!units.length||units.some(k=>!Number.isSafeInteger(r.stats[k])||r.stats[k]<0)||!units.some(k=>r.stats[k]>0))return hold('RETAINED_PARTICIPATION_UNPROVEN');
    }
   }
  }catch{return hold('RETAINED_SOURCE_SCHEMA_INVALID');}
  if(!Number.isSafeInteger(value)||Math.abs(value)>5000)return hold('UNSUPPORTED_RETAINED_STAT_VALUE');
  return {status:'RETAINED_STAT_RESOLVED',sport,source:archive.source,nativeGameId:q.nativeGameId,playerKey:q.playerKey,stat:q.stat,role:q.role??null,team:q.team,opponent:q.opponent,date:r.date??null,season:r.season??null,week:r.week??null,nativeStart:r.start??null,value,participation:'PLAYED',...flags};
 }
 return {sport,source:archive.source,resolve};
}
// Explicit bridge. No name matching, no inferred game ID equivalence, no
// fabricated completion time from a calendar date or a historical box score.
function prepare(record,receipt,bindings,archives,{clock=()=>new Date().toISOString()}={}){
 if(record?.contract!=='prop-lock-pregame-commitment-v1'||receipt?.sha256!==digest(record)||!Array.isArray(record.rows)||record.rows.length>50||!Array.isArray(bindings)||bindings.length>50)return {...hold('INVALID_COMMITMENT_OR_BINDINGS'),outcomes:[],rows:[]};
 const now=clock(),indexes=new Map(),outcomes=new Map(),rows=[];
 if(!time(now))return {...hold('INVALID_CLOCK'),outcomes:[],rows:[]};
 for(const r of record.rows){
  const withheld=reason=>rows.push({id:r.id,status:'WITHHELD',reason});
  if(r.status!=='CAPTURED_UNVERIFIED'){withheld('CAPTURE_WITHHELD');continue;}
  const bs=bindings.filter(b=>b?.rowId===r.id);
  if(bs.length!==1){withheld(bs.length?'AMBIGUOUS_EVENT_BINDING':'EVENT_BINDING_REQUIRED');continue;}
  const b=bs[0],m=r.market;
  if(b.sport!==m.sport||b.eventId!==m.eventId||b.playerKey!==m.playerKey||b.team!==m.team||b.opponent!==m.opponent||(b.role??null)!==(m.role??null)||b.stat!==m.stat||!text(b.mappingEvidence)||!text(b.finalEvidence)||!text(b.source)||!text(b.nativeGameId)){withheld('EVENT_BINDING_CONFLICT');continue;}
  if(!time(b.startsAt)||Date.parse(b.startsAt)!==Date.parse(r.event.startsAt)||!time(b.completedAt)||!time(b.observedAt)||Date.parse(b.completedAt)<=Date.parse(b.startsAt)||Date.parse(b.observedAt)<Date.parse(b.completedAt)||Date.parse(b.observedAt)>Date.parse(now)||b.eventStatus!=='FINAL'){withheld('FINAL_TIMING_EVIDENCE_REQUIRED');continue;}
  if(m.sport!=='NFL'&&(!day(b.date)||Math.abs(Date.parse(b.date)-Date.parse(b.startsAt.slice(0,10)))>86400000)){withheld('EVENT_DATE_BINDING_CONFLICT');continue;}
  const a=archives?.[m.sport];
  if(!a||a.source!==b.source||a.source===m.source){withheld('RETAINED_SOURCE_NOT_ALIGNED');continue;}
  const k=m.sport;
  if(!indexes.has(k)){try{indexes.set(k,makeIndex(k,a));}catch{indexes.set(k,null);}}
  const idx=indexes.get(k);if(!idx){withheld('RETAINED_ARCHIVE_INVALID');continue;}
  const x=idx.resolve({...b,stat:m.stat});
  if(x.status!=='RETAINED_STAT_RESOLVED'){withheld(x.reason);continue;}
  if(x.nativeStart!==null&&(!time(x.nativeStart)||Date.parse(x.nativeStart)!==Date.parse(b.startsAt))){withheld('RETAINED_START_CONFLICT');continue;}
  const o={sport:m.sport,eventId:m.eventId,playerKey:m.playerKey,stat:m.stat,role:m.role??null,team:m.team,opponent:m.opponent,startsAt:b.startsAt,completedAt:b.completedAt,observedAt:b.observedAt,eventStatus:'FINAL',participation:x.participation,value:x.value,source:x.source};
  const key=JSON.stringify([o.sport,o.eventId,o.playerKey,o.stat,o.role,o.team,o.opponent]);
  const prior=outcomes.get(key);
  // Multiple books can share one stat result. Conflicting bindings suppress it.
  const signature=digest({o,nativeGameId:b.nativeGameId,date:b.date??null,season:b.season??null,week:b.week??null});
  if(prior&&prior.signature!==signature)outcomes.set(key,{conflict:true});
  else if(!prior)outcomes.set(key,{o,signature});
  rows.push({id:r.id,status:'RETAINED_STAT_PREPARED_UNVERIFIED',reason:null});
 }
 const ready=[...outcomes.values()].filter(x=>!x.conflict).map(x=>x.o);
 const comparison=grade(record,receipt,ready,{clock:()=>now});
 if(Array.isArray(comparison.rows)){
  comparison.rows=comparison.rows.map((r,i)=>rows[i].status==='WITHHELD'?{id:r.id,status:'WITHHELD',reason:rows[i].reason,comparison:null}:r);
  comparison.counts={submitted:comparison.rows.length,compared:comparison.rows.filter(r=>r.comparison!==null).length,withheld:comparison.rows.filter(r=>r.comparison===null).length};
  comparison.status=comparison.counts.compared?'DESCRIPTIVE_COMPARISONS_UNVERIFIED':'NO_COMPARABLE_OUTCOMES';
 }
 return {contract:'prop-lock-retained-results-v1',status:ready.length?'RETAINED_RESULTS_PREPARED_UNVERIFIED':'NO_RETAINED_RESULTS_READY',rows,outcomes:ready,comparison,...flags};
}
async function loadArchive(sport){
 if(sport==='NFL'){
  const fs=require('node:fs');return {source:'REPOSITORY_NFLVERSE_ARCHIVE',data:{rows:nflRows(fs.readFileSync('data/nfl_history_2023_2025.csv','utf8'),fs.readFileSync('index.html','utf8'))}};
 }
 return require('./multisport-retained-audit.cjs').load(sport);
}
module.exports={makeIndex,prepare,nativeGame,player,role,loadArchive,scopes};
