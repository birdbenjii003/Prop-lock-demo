'use strict';
// Exact ESPN snapshot alignment; no provider fetch or source authentication.
const CONTRACT='prop-lock-nfl-week-bridge-v1';
const TEAMS=new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' '));
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function timestamp(v){
 if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v))return null;
 const n=Date.parse(v);return Number.isFinite(n)&&new Date(n).toISOString()===v.replace(/Z$/,v.includes('.')?'Z':'.000Z')?n:null;
}
const calendar=e=>Number.isInteger(e.season)&&e.season>=1990&&e.season<=2100&&e.seasonType===2&&Number.isInteger(e.week)&&e.week>=1&&e.week<=18;
function teams(e){
 if(!Array.isArray(e.teams)||e.teams.length!==2||e.teams.some(t=>!obj(t)||!TEAMS.has(t.abbreviation))||new Set(e.teams.map(t=>t.homeAway)).size!==2||!e.teams.every(t=>['home','away'].includes(t.homeAway)))return null;
 const codes=e.teams.map(t=>t.abbreviation);return new Set(codes).size===2?codes.sort():null;
}
function snapshot(s,now){
 if(!obj(s)||s.schemaVersion!==1||s.sport!=='NFL'||s.type!=='schedule'||s.source!=='ESPN'||s.verification!=='unverified'||s.scope!=='provider_default_scoreboard'||!Array.isArray(s.events)||s.count!==s.events.length||s.count<1||s.count>100)return null;
 const fetched=timestamp(s.fetchedAt);if(fetched===null||fetched>now)return null;
 const ids=new Set();
 for(const e of s.events){
  if(!obj(e)||typeof e.id!=='string'||!/^\d+$/.test(e.id)||ids.has(e.id)||timestamp(e.kickoff)===null||!teams(e))return null;
  ids.add(e.id);
 }
 return {fetched,events:s.events};
}
function alignNflWeek(event,cut,schedule,completedSchedule,snapshotAt){
 const base={contract:CONTRACT,source:'ESPN',sourceVerified:false,cutoffVerified:false,season:null,eventWeek:null,nflThrough:null};
 const fail=(reason,extra={})=>({...base,...extra,status:'WITHHELD',reason});
 if(schedule==null)return fail('NFL_EVENT_WEEK_ALIGNMENT_REQUIRED');
 const now=timestamp(snapshotAt),current=now===null?null:snapshot(schedule,now);
 if(!current)return fail('NFL_SCHEDULE_INVALID');
 if(now-current.fetched>360*60000)return fail('NFL_SCHEDULE_STALE');
 const match=current.events.find(e=>e.id===event?.eventId);
 if(!match||event.sport!=='NFL'||timestamp(match.kickoff)!==timestamp(event.startsAt)||timestamp(match.kickoff)<=now||match.state!=='pre'||match.completed===true||!Array.isArray(event.teams)||JSON.stringify(teams(match))!==JSON.stringify([...event.teams].sort()))return fail('NFL_SCHEDULE_EVENT_MISMATCH');
 if(!calendar(match))return fail('NFL_REGULAR_SEASON_WEEK_UNAVAILABLE');
 const fields={season:match.season,eventWeek:match.week,scheduleFetchedAt:schedule.fetchedAt};
 if(!obj(cut)||Object.keys(cut).some(k=>!['season','week'].includes(k))||cut.season!==match.season||!Number.isInteger(cut.week)||cut.week<1||cut.week>=match.week)return fail('NFL_CUTOFF_NOT_BEFORE_EVENT_WEEK',fields);
 const previous=snapshot(completedSchedule,now);
 if(!previous)return fail('NFL_COMPLETED_WEEK_SCHEDULE_REQUIRED',fields);
 // Provider-default data does not identify byes or guarantee completeness.
 // Only accept a full 16-game / 32-team regular-season week; otherwise hold.
 if(previous.events.length!==16||previous.events.some(e=>!calendar(e)||e.season!==cut.season||e.week!==cut.week||e.state!=='post'||e.completed!==true||timestamp(e.kickoff)>=previous.fetched)||new Set(previous.events.flatMap(teams)).size!==32)return fail('NFL_COMPLETED_WEEK_COVERAGE_INSUFFICIENT',fields);
 if(previous.events.some(e=>e.id===match.id||timestamp(e.kickoff)>=timestamp(match.kickoff)))return fail('NFL_COMPLETED_WEEK_EVENT_CONFLICT',fields);
 return {...base,...fields,status:'ALIGNED_SUPPLIED_UNVERIFIED',reason:null,nflThrough:{season:cut.season,week:cut.week},completedScheduleFetchedAt:completedSchedule.fetchedAt};
}
module.exports={alignNflWeek};
