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
 if(!obj(s)||s.schemaVersion!==1||s.sport!=='NFL'||s.type!=='schedule'||s.source!=='ESPN'||s.verification!=='unverified'||!['provider_default_scoreboard','provider_explicit_week_scoreboard'].includes(s.scope)||!Array.isArray(s.events)||s.count!==s.events.length||s.count<1||s.count>100)return null;
 const fetched=timestamp(s.fetchedAt);if(fetched===null||fetched>now)return null;
 const ids=new Set();
 for(const e of s.events){
  if(!obj(e)||typeof e.id!=='string'||!/^\d+$/.test(e.id)||ids.has(e.id)||timestamp(e.kickoff)===null||!teams(e))return null;
  ids.add(e.id);
 }
 return {fetched,events:s.events};
}
function validateCalendar(m,now){
 if(!obj(m)||m.schemaVersion!==1||m.source!=='nflverse/nfldata'||m.verification!=='unverified'||!Number.isInteger(m.season)||m.season<2021||m.season>2100||!Array.isArray(m.games)||m.games.length!==272)return null;
 const fetched=timestamp(m.fetchedAt);if(fetched===null||fetched>now||now-fetched>7*86400000)return null;
 const ids=new Map(),teamWeeks=new Set(),counts=new Map(),weeks=new Set();
 for(const g of m.games){
  if(!obj(g)||typeof g.id!=='string'||!/^\d+$/.test(g.id)||ids.has(g.id)||!Number.isInteger(g.week)||g.week<1||g.week>18||!TEAMS.has(g.home)||!TEAMS.has(g.away)||g.home===g.away||(g.kickoff!==null&&timestamp(g.kickoff)===null))return null;
  for(const t of [g.home,g.away]){const k=g.week+':'+t;if(teamWeeks.has(k))return null;teamWeeks.add(k);counts.set(t,(counts.get(t)??0)+1);}
  weeks.add(g.week);ids.set(g.id,g);
 }
 if(weeks.size!==18||counts.size!==32||[...counts.values()].some(n=>n!==17))return null;
 return {season:m.season,ids};
}
function mappedCalendar(e,manifest){
 const g=manifest.ids.get(e.id);
 if(!g||g.kickoff===null||timestamp(g.kickoff)!==timestamp(e.kickoff)||e.teams.find(t=>t.homeAway==='home')?.abbreviation!==g.home||e.teams.find(t=>t.homeAway==='away')?.abbreviation!==g.away)return null;
 if((e.season!==undefined&&e.season!==manifest.season)||(e.seasonType!==undefined&&e.seasonType!==2)||(e.week!==undefined&&e.week!==g.week))return null;
 return {...e,season:manifest.season,seasonType:2,week:g.week};
}
function alignNflWeek(event,cut,schedule,completedSchedule,snapshotAt,nflCalendar){
 const base={contract:CONTRACT,source:'ESPN',sourceVerified:false,cutoffVerified:false,season:null,eventWeek:null,nflThrough:null};
 const fail=(reason,extra={})=>({...base,...extra,status:'WITHHELD',reason});
 if(schedule==null)return fail('NFL_EVENT_WEEK_ALIGNMENT_REQUIRED');
 const now=timestamp(snapshotAt),current=now===null?null:snapshot(schedule,now);
 if(!current||schedule.scope!=='provider_default_scoreboard')return fail('NFL_SCHEDULE_INVALID');
 const manifest=nflCalendar==null?null:validateCalendar(nflCalendar,now);
 if(nflCalendar!=null&&!manifest)return fail('NFL_SEASON_CALENDAR_INVALID');
 if(now-current.fetched>360*60000)return fail('NFL_SCHEDULE_STALE');
 let match=current.events.find(e=>e.id===event?.eventId);
 if(match&&manifest){match=mappedCalendar(match,manifest);if(!match)return fail('NFL_SEASON_CALENDAR_CONFLICT');}
 if(!match||event.sport!=='NFL'||timestamp(match.kickoff)!==timestamp(event.startsAt)||timestamp(match.kickoff)<=now||match.state!=='pre'||match.completed===true||!Array.isArray(event.teams)||JSON.stringify(teams(match))!==JSON.stringify([...event.teams].sort()))return fail('NFL_SCHEDULE_EVENT_MISMATCH');
 if(!calendar(match))return fail('NFL_REGULAR_SEASON_WEEK_UNAVAILABLE');
 const fields={season:match.season,eventWeek:match.week,scheduleFetchedAt:schedule.fetchedAt};
 if(!obj(cut)||Object.keys(cut).some(k=>!['season','week'].includes(k))||cut.season!==match.season||!Number.isInteger(cut.week)||cut.week<1||cut.week>=match.week)return fail('NFL_CUTOFF_NOT_BEFORE_EVENT_WEEK',fields);
 const previous=snapshot(completedSchedule,now);
 if(!previous)return fail('NFL_COMPLETED_WEEK_SCHEDULE_REQUIRED',fields);
 // A short week is admissible only when the entire 272-game season
 // reconciles and the exact expected game IDs, sides and kickoff times are present.
 const priorEvents=manifest?previous.events.map(e=>mappedCalendar(e,manifest)):previous.events;
 const expected=manifest?[...manifest.ids.values()].filter(g=>g.week===cut.week):null;
 const expectedIds=expected?new Set(expected.map(g=>g.id)):null;
 const fullCoverage=expectedIds?manifest.season===cut.season&&priorEvents.length===expectedIds.size&&priorEvents.every(e=>e&&expectedIds.has(e.id)):priorEvents.length===16&&new Set(priorEvents.flatMap(teams)).size===32;
 if(!fullCoverage||priorEvents.some(e=>!e||!calendar(e)||e.season!==cut.season||e.week!==cut.week||e.state!=='post'||e.completed!==true||(manifest&&!['STATUS_FINAL','STATUS_FINAL_OVERTIME'].includes(e.statusName))||timestamp(e.kickoff)>=previous.fetched))return fail('NFL_COMPLETED_WEEK_COVERAGE_INSUFFICIENT',fields);
 if(previous.events.some(e=>e.id===match.id||timestamp(e.kickoff)>=timestamp(match.kickoff)))return fail('NFL_COMPLETED_WEEK_EVENT_CONFLICT',fields);
 return {...base,...fields,status:'ALIGNED_SUPPLIED_UNVERIFIED',reason:null,nflThrough:{season:cut.season,week:cut.week},completedScheduleFetchedAt:completedSchedule.fetchedAt,coverageBasis:manifest?'FULL_SEASON_CALENDAR_RECONCILED':'ALL_32_TEAMS',completedGames:priorEvents.length,byeTeams:manifest?32-2*priorEvents.length:null};
}
module.exports={alignNflWeek,validateCalendar,mappedCalendar,snapshot,timestamp};
