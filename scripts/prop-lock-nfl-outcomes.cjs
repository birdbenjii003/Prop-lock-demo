'use strict';
// Descriptive postgame research outcomes, NOT sportsbook settlement or calibration.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {timestamp,validateCalendar,snapshot,mappedCalendar}=require('./prop-lock-nfl-week-bridge.cjs');
const stats={'Passing Yards':['passing_yards','attempts'],'Rushing Yards':['rushing_yards','carries'],'Receiving Yards':['receiving_yards','targets']};
const canonical=t=>({LA:'LAR',WAS:'WSH'})[t]??t;
const read=(p,limit)=>{const s=fs.statSync(p);if(!s.isFile()||s.size<1||s.size>limit)throw Error('INVALID_SOURCE');return fs.readFileSync(p,'utf8');};
const disabled={marketLineVerified:false,identityMappingVerified:false,settlementVerified:false,calibrationVerified:false,projection_enabled:false};
function gradeCompletedNflResearch(input,options={}){
 const base={contract:'prop-lock-nfl-outcome-v1',...disabled,rows:[]};
 const fail=reason=>({...base,status:'UNAVAILABLE',reason});
 const now=timestamp(input?.snapshotAt??new Date().toISOString());
 if(now===null||!Array.isArray(input?.markets)||!input.markets.length||input.markets.length>50||input.markets.some(m=>!m||typeof m.id!=='string'||!m.id||m.id.length>100)||new Set(input.markets.map(m=>m.id)).size!==input.markets.length)return fail('INVALID_OUTCOME_BATCH');
 const root=options.rootDir??path.join(__dirname,'..'),dir=options.liveDir??path.join(root,'data','live');
 let manifest,archive,rowsByPlayer;
 try{
  manifest=validateCalendar(JSON.parse(read(path.join(dir,'nfl_week_calendar.json'),2000000)),now);
  archive=JSON.parse(read(path.join(dir,'nfl_completed_weeks.json'),2000000));
  if(!manifest||archive?.schemaVersion!==1||!archive.weeks||typeof archive.weeks!=='object'||Array.isArray(archive.weeks))return fail('OUTCOME_COMPLETION_EVIDENCE_INVALID');
  const html=read(path.join(root,'index.html'),2000000),start=html.indexOf('function parseCsv(raw)'),end=html.indexOf('function setMode(v)',start);
  if(start<0||end<=start)throw Error('IMPORTER_MISSING');
  const ctx=vm.createContext({});vm.runInContext(html.slice(start,end),ctx,{timeout:2000});
  const raw=ctx.parseCsv(read(path.join(root,'data','nfl_'+manifest.season+'.csv'),5000000).replace(/^\uFEFF/,''));
  const header=Array.from(raw[0]??[]),idx=Object.fromEntries(header.map((s,i)=>[s,i]));
  if(new Set(header).size!==header.length||['player_id','recent_team','opponent_team','season','week','season_type',...Object.values(stats).flat()].some(k=>!Object.hasOwn(idx,k)))throw Error('STAT_FIELDS_MISSING');
  rowsByPlayer=new Map();
  for(const r of raw.slice(1)){
   if(r.length!==header.length||r[idx.season_type]!=='REG'||Number(r[idx.season])!==manifest.season||!/^00-\d{7}$/.test(r[idx.player_id]))continue;
   const k=r[idx.player_id]+'|'+r[idx.week];
   if(!rowsByPlayer.has(k))rowsByPlayer.set(k,[]);
   rowsByPlayer.get(k).push(Object.fromEntries(header.map((h,i)=>[h,r[i]])));
  }
 }catch{return fail('OUTCOME_SOURCE_UNAVAILABLE');}
 const complete=new Map();
 for(const [key,s] of Object.entries(archive.weeks)){
  const m=key.match(/^(\d{4})-(\d{2})$/);
  if(!m||Number(m[1])!==manifest.season)continue;
  const week=Number(m[2]),prior=snapshot(s,now);
  if(!prior)continue;
  const expected=[...manifest.ids.values()].filter(g=>g.week===week);
  const aligned=prior.events.map(e=>mappedCalendar(e,manifest));
  if(!expected.length||aligned.length!==expected.length||aligned.some(e=>!e||e.week!==week||e.state!=='post'||e.completed!==true||!['STATUS_FINAL','STATUS_FINAL_OVERTIME'].includes(e.statusName)||timestamp(e.kickoff)>=prior.fetched))continue;
  for(const e of aligned)complete.set(e.id,e);
 }
 const rows=[];
 for(const m of input.markets){
  const hold=reason=>rows.push({id:m.id,status:'WITHHELD',reason,outcome:null,...disabled});
  if(typeof m.eventId!=='string'||!/^id:00-\d{7}$/.test(m.playerKey??'')||!Object.hasOwn(stats,m.stat)||!Number.isFinite(m.line)||m.line<0||m.line>1000||typeof m.team!=='string'||typeof m.source!=='string'||!m.source.trim()){hold('INVALID_OUTCOME_MARKET');continue;}
  const event=complete.get(m.eventId),g=manifest.ids.get(m.eventId);
  if(!event||!g){hold('COMPLETED_EVENT_NOT_RETAINED');continue;}
  const observed=timestamp(m.observedAt);
  if(observed===null||observed>=timestamp(g.kickoff)){hold('PREGAME_LINE_TIMESTAMP_REQUIRED');continue;}
  const team=canonical(m.team),opp=g.home===team?g.away:g.away===team?g.home:null;
  if(!opp||(m.opponent!==undefined&&canonical(m.opponent)!==opp)){hold('OUTCOME_TEAM_CONFLICT');continue;}
  const candidates=rowsByPlayer.get(m.playerKey.slice(3)+'|'+g.week)??[];
  if(candidates.length!==1){hold(candidates.length?'AMBIGUOUS_OUTCOME_STAT':'OUTCOME_STAT_UNAVAILABLE');continue;}
  const r=candidates[0],numeric=v=>typeof v==='string'&&/^-?\d+$/.test(v)?Number(v):NaN;
  if(canonical(r.recent_team)!==team||canonical(r.opponent_team)!==opp){hold('OUTCOME_PLAYER_TEAM_CONFLICT');continue;}
  const [field,usageField]=stats[m.stat],actual=numeric(r[field]),usage=numeric(r[usageField]);
  // No inference of participation from a zero or absent opportunity row.
  // Some valid zero-usage appearances will intentionally be withheld.
  if(!Number.isSafeInteger(actual)||!Number.isSafeInteger(usage)||usage<=0){hold('OUTCOME_USAGE_OR_STAT_UNVERIFIED');continue;}
  rows.push({id:m.id,status:'STAT_COMPARISON_UNVERIFIED',reason:null,outcome:actual>m.line?'ABOVE':actual<m.line?'BELOW':'EQUAL',actual,line:m.line,usage,usageField,season:manifest.season,week:g.week,eventId:g.id,playerKey:m.playerKey,source:'RETAINED_REPOSITORY_WEEKLY_STATS',...disabled});
 }
 return {...base,rows,status:rows.some(r=>r.outcome)?'OUTCOMES_COMPARED_UNVERIFIED':'NO_OUTCOME_EVIDENCE'};
}
module.exports={gradeCompletedNflResearch};
