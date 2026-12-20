'use strict';
// Source-corroborated availability context only; no health or eligibility proof.
const fs=require('node:fs'),path=require('node:path');
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const TEAMS='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const id=x=>typeof x==='string'&&/^\d{1,12}$/.test(x);
const word=x=>typeof x==='string'&&x.trim().length>0&&x.length<=100;
const norm=s=>String(s??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(jr|sr|ii|iii|iv)\b\.?/g,'').replace(/[^a-z0-9]/g,'');
const exactName=s=>String(s??'').trim().toLowerCase();
const age=(x,now,hours)=>{const n=timestamp(x);return n!==null&&n<=now&&now-n<=hours*3600000;};
const read=(dir,file,max)=>{try{const p=path.join(dir,file),stat=fs.statSync(p);if(!stat.isFile()||stat.size<1||stat.size>max)return null;return JSON.parse(fs.readFileSync(p,'utf8'));}catch{return null;}};
function loadAvailability(dir,snapshotAt){
 const now=timestamp(snapshotAt),cross=read(dir,'nfl_player_crosswalk.json',10_000_000),injury=read(dir,'nfl_injuries.json',1_500_000);
 const gsis=new Map(),espn=new Map(),rosters=new Map(),rosterById=new Map(),injuriesById=new Map();
 const add=(map,key,value)=>{const a=map.get(key)??[];a.push(value);map.set(key,a);};
 let crossStatus='CROSSWALK_UNAVAILABLE',injuryStatus='INJURY_REPORT_UNAVAILABLE';
 if(obj(cross)&&cross.schemaVersion===1&&cross.source==='nflverse/players'&&cross.verification==='unverified'&&Array.isArray(cross.entries)&&cross.entries.length===cross.count&&cross.count>0&&cross.count<=100000&&cross.entries.every(x=>obj(x)&&/^00-\d{7}$/.test(x.gsisId??'')&&id(x.espnId)&&word(x.name)&&typeof x.position==='string')){
  crossStatus=age(cross.fetchedAt,now,168)?'CROSSWALK_CURRENT':'CROSSWALK_STALE_OR_FUTURE';
  if(crossStatus==='CROSSWALK_CURRENT')for(const e of cross.entries){add(gsis,e.gsisId,e);add(espn,e.espnId,e);}
 }
 for(const team of TEAMS){
  const file=team==='ATL'?'nfl_roster_pilot_ATL.json':'nfl_roster_'+team+'.json',r=read(dir,file,100000);
  const valid=obj(r)&&r.schemaVersion===1&&r.sport==='NFL'&&r.type==='roster'&&r.source==='ESPN'&&r.verification==='unverified'&&r.team===team&&['single_team_pilot','controlled_batch'].includes(r.scope)&&Array.isArray(r.athletes)&&r.count===r.athletes.length&&r.count>=1&&r.count<=125&&r.athletes.every(a=>obj(a)&&id(a.espnId)&&word(a.displayName))&&new Set(r.athletes.map(a=>a.espnId)).size===r.count&&timestamp(r.fetchedAt)!==null&&timestamp(r.fetchedAt)<=now;
  if(!valid){rosters.set(team,{status:'ROSTER_UNAVAILABLE'});continue;}
  const status=age(r.fetchedAt,now,36)?'ROSTER_CURRENT':'ROSTER_STALE';
  rosters.set(team,{status,fetchedAt:r.fetchedAt});
  for(const a of r.athletes)add(rosterById,a.espnId,{...a,team,status,fetchedAt:r.fetchedAt});
 }
 const methods=['ATHLETE_FIELD','ATHLETE_UID','ATHLETE_API_REF','ATHLETE_PROFILE_LINK'];
 if(obj(injury)&&injury.schemaVersion===1&&injury.sport==='NFL'&&injury.type==='injuries'&&injury.source==='ESPN'&&injury.verification==='unverified'&&injury.scope==='league_injury_pilot'&&Array.isArray(injury.teamsReported)&&new Set(injury.teamsReported).size===injury.teamsReported.length&&injury.teamsReported.every(t=>TEAMS.includes(t))&&Array.isArray(injury.injuries)&&injury.count===injury.injuries.length&&injury.count>=1&&injury.count<=1000&&injury.injuries.every(x=>obj(x)&&TEAMS.includes(x.team)&&injury.teamsReported.includes(x.team)&&word(x.displayName)&&word(x.designation)&&(x.espnId==null||id(x.espnId)&&methods.includes(x.espnIdEvidence)))){
  injuryStatus=age(injury.fetchedAt,now,12)?'INJURY_REPORT_CURRENT':'INJURY_REPORT_STALE_OR_FUTURE';
  if(injuryStatus==='INJURY_REPORT_CURRENT')for(const e of injury.injuries)if(e.espnId)add(injuriesById,e.espnId,e);
 }
 return {crossStatus,injuryStatus,crossFetchedAt:cross?.fetchedAt??null,injuryFetchedAt:injury?.fetchedAt??null,teamsReported:injuryStatus==='INJURY_REPORT_CURRENT'?new Set(injury.teamsReported):new Set(),gsis,espn,rosters,rosterById,injuriesById,coverage:{rosterTeamsPresent:[...rosters.values()].filter(r=>r.status!=='ROSTER_UNAVAILABLE').length,rosterTeamsCurrent:[...rosters.values()].filter(r=>r.status==='ROSTER_CURRENT').length,injuryEntries:injuryStatus==='INJURY_REPORT_CURRENT'?injury.count:0}};
}
function assessAvailability(e,player,team){
 const base={contract:'prop-lock-nfl-availability-v1',identityStatus:'UNRESOLVED',rosterStatus:'UNRESOLVED',injuryStatus:e.injuryStatus,designation:null,scenarioGate:'HISTORICAL_ONLY_CONTEXT_UNAVAILABLE',sourceVerified:false,currentRosterVerified:false,upcomingAvailabilityVerified:false,automaticAdjustment:null,crosswalkFetchedAt:e.crossFetchedAt,rosterFetchedAt:null,injuryFetchedAt:e.injuryFetchedAt};
 const fail=(reason,extra={})=>({...base,...extra,reason});
 if(e.crossStatus!=='CROSSWALK_CURRENT')return fail(e.crossStatus);
 const g=/^id:(00-\d{7})$/.exec(player?.playerKey??'')?.[1],rows=e.gsis.get(g)??[];
 if(!rows.length)return fail('GSIS_ID_NOT_MAPPED');
 const ids=new Set(rows.map(x=>x.espnId));
 if(ids.size!==1||new Set((e.espn.get(rows[0].espnId)??[]).map(x=>x.gsisId)).size!==1)return fail('CROSSWALK_ID_CONFLICT');
 if(!norm(player.name)||rows.some(x=>norm(x.name)!==norm(player.name)))return fail('CROSSWALK_NAME_CONFLICT');
 const positions=new Set(rows.map(x=>x.position.toUpperCase()).filter(Boolean));
 if(positions.size>1||(['QB','RB','WR','TE'].includes(player.position)&&positions.size&& !positions.has(player.position)))return fail('CROSSWALK_POSITION_CONFLICT');
 const athleteId=rows[0].espnId,roster=e.rosters.get(team),matches=e.rosterById.get(athleteId)??[];
 const resolved={identityStatus:'CROSSWALK_ID_RESOLVED',rosterStatus:roster?.status??'ROSTER_UNAVAILABLE',rosterFetchedAt:roster?.fetchedAt??null};
 if(roster?.status!=='ROSTER_CURRENT')return fail(resolved.rosterStatus,resolved);
 if(e.coverage.rosterTeamsPresent!==32)return fail('ROSTER_LEAGUE_COVERAGE_INCOMPLETE',resolved);
 if(matches.length!==1||matches[0].team!==team)return fail(matches.length>1?'CROSS_TEAM_ROSTER_ID_CONFLICT':'PLAYER_NOT_ON_SELECTED_ROSTER',resolved);
 const a=matches[0];
 if(norm(a.displayName)!==norm(player.name))return fail('ROSTER_NAME_CONFLICT',resolved);
 if(positions.size&&word(a.position)&&!positions.has(a.position.toUpperCase()))return fail('ROSTER_POSITION_CONFLICT',resolved);
 const linked={...resolved,identityStatus:'ID_AND_ROSTER_CORROBORATED_UNVERIFIED',rosterStatus:'ROSTER_ID_MATCH_UNVERIFIED',espnId:athleteId};
 if(e.injuryStatus!=='INJURY_REPORT_CURRENT')return fail(e.injuryStatus,linked);
 if(!e.teamsReported.has(team))return fail('INJURY_TEAM_NOT_REPORTED',linked);
 const reports=e.injuriesById.get(athleteId)??[];
 if(!reports.length)return fail('NO_MATCHED_INJURY_ENTRY_NOT_CLEARANCE',linked);
 if(reports.length!==1)return fail('DUPLICATE_INJURY_ID',linked);
 const r=reports[0];
 if(r.team!==team||exactName(r.displayName)!==exactName(a.displayName))return fail('INJURY_TEAM_OR_NAME_CONFLICT',linked);
 const d=r.designation.trim(),status=d.toLowerCase();
 const scenarioGate=['out','injured reserve','suspension','inactive'].includes(status)?'HOLD_REPORTED_UNAVAILABLE': ['questionable','doubtful'].includes(status)?'REPORTED_UNCERTAIN_REVIEW_ONLY':status==='active'?'REPORTED_ACTIVE_NOT_CLEARANCE':'REPORTED_OTHER_REVIEW_ONLY';
 return {...base,...linked,injuryStatus:'ID_TEAM_NAME_MATCH_UNVERIFIED',designation:d,scenarioGate,reason:null,espnIdEvidence:r.espnIdEvidence};
}
module.exports={loadAvailability,assessAvailability};
