'use strict';
// Bounded read-only ESPN NFL calendar probe. Regular-season weeks only.
// Structural validation is not authentication or proof of a complete season.
const BASE='https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard';
const id=v=>typeof v==='string'&&/^[1-9]\d*$/.test(v);
const team=v=>typeof v==='string'&&/^[A-Z]{2,3}$/.test(v);
const textTime=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?Z$/.test(v))return null;
 const t=Date.parse(v);if(!Number.isFinite(t))return null;
 const canonical=v.length===17?v.slice(0,-1)+':00.000Z':v.length===20?v.slice(0,-1)+'.000Z':v;
 return new Date(t).toISOString()===canonical?t:null;
};
const regular=(year,week)=>Number.isInteger(year)&&year>=2000&&year<=2100&&Number.isInteger(week)&&week>=1&&week<=18;
const status=s=>s?.type?.name==='STATUS_FINAL'&&s.type.completed===true&&s.type.state==='post'?'FINAL':s?.type?.name==='STATUS_SCHEDULED'&&s.type.completed===false&&s.type.state==='pre'?'SCHEDULED':null;
const fail=reason=>({status:'UNAVAILABLE',reason,games:[],projection_enabled:false,coverageVerified:false});
function parseWeek(raw,{season,week}={}){
 if(!regular(season,week)||raw?.season?.year!==season||raw.season.type!==2||raw?.week?.number!==week||!Array.isArray(raw.events)||!raw.events.length||raw.events.length>16)return fail('REGULAR_WEEK_SCOPE_UNVERIFIED');
 const games=[],seen=new Set(),teams=new Set();
 for(const e of raw.events){
  if(!id(e?.id)||seen.has(e.id))return fail('EVENT_IDENTITY_CONFLICT');
  seen.add(e.id);
  if(e.season?.year!==season||e.season?.type!==2||e.week?.number!==week)return fail('EVENT_WEEK_MISMATCH');
  const c=Array.isArray(e.competitions)&&e.competitions.length===1?e.competitions[0]:null;
  const start=textTime(e.date),state=status(e.status);
  if(!c||c.id!==e.id||start===null||textTime(c.date)!==start||!Array.isArray(c.competitors)||c.competitors.length!==2||status(c.status)!==state)return fail('EVENT_STRUCTURE_UNVERIFIED');
  const h=c.competitors.filter(x=>x.homeAway==='home'),a=c.competitors.filter(x=>x.homeAway==='away');
  if(h.length!==1||a.length!==1||!id(h[0].team?.id)||!id(a[0].team?.id)||h[0].team.id===a[0].team.id||!team(h[0].team?.abbreviation)||!team(a[0].team?.abbreviation)||h[0].team.abbreviation===a[0].team.abbreviation)return fail('TEAM_IDENTITY_UNVERIFIED');
  for(const x of [h[0].team,a[0].team]){if(teams.has(x.id))return fail('DUPLICATE_WEEK_TEAM');teams.add(x.id);}
  games.push({eventId:e.id,startsAt:new Date(start).toISOString(),home:h[0].team.abbreviation,away:a[0].team.abbreviation,homeId:h[0].team.id,awayId:a[0].team.id,state:state??'OTHER'});
 }
 return {status:'REGULAR_WEEK_OBSERVED',season,week,games,coverageVerified:false,projection_enabled:false};
}
// Only a prospective observation can align a pregame selection. No retroactive
// use of final scores to claim prior-week readiness as of an earlier timestamp.
function align({current,previous,season,week,eventId,teams,startsAt,observedAt,snapshotAt}={}){
 const observed=textTime(observedAt),snapshot=textTime(snapshotAt),start=textTime(startsAt);
 const unavailable=reason=>({status:'UNAVAILABLE',reason,nflThrough:null,coverageVerified:false,projection_enabled:false});
 if(!regular(season,week)||week<2||!id(eventId)||!Array.isArray(teams)||teams.length!==2||!teams.every(team)||new Set(teams).size!==2||start===null||observed===null||snapshot===null||observed>snapshot||snapshot-observed>15*60000||snapshot>=start)return unavailable('INVALID_OR_STALE_PREGAME_SELECTION');
 const cur=parseWeek(current,{season,week}),prev=parseWeek(previous,{season,week:week-1});
 if(cur.status!=='REGULAR_WEEK_OBSERVED'||prev.status!=='REGULAR_WEEK_OBSERVED')return unavailable('WEEK_SCOPE_UNVERIFIED');
 const e=cur.games.find(g=>g.eventId===eventId);
 if(!e||e.state!=='SCHEDULED'||textTime(e.startsAt)!==start||!teams.includes(e.home)||!teams.includes(e.away))return unavailable('PREGAME_EVENT_MISMATCH');
 if(prev.games.some(g=>g.state!=='FINAL'||textTime(g.startsAt)>=observed))return unavailable('PREVIOUS_WEEK_NOT_FINAL');
 if(cur.games.some(g=>textTime(g.startsAt)<=Math.max(...prev.games.map(p=>textTime(p.startsAt)))))return unavailable('OVERLAPPING_WEEK_SCHEDULE');
 return {status:'REGULAR_WEEK_ALIGNMENT_OBSERVED',eventId,season,week,previousWeekGames:prev.games.length,nflThroughCandidate:{season,week:week-1},nflThrough:null,coverageVerified:false,projection_enabled:false,limitation:'SOURCE_COMPLETENESS_AND_AUTHENTICITY_NOT_VERIFIED'};
}
async function probe({fetcher=fetch,season=2025,week=10,clock=Date.now,pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!regular(season,week)||week<2)throw Error('INVALID_PROBE_SCOPE');
 const observations=[];let requests=0;
 for(const n of [week-1,week]){
  if(requests)await pause(300);requests++;
  try{
   const res=await fetcher(BASE+'?dates='+season+'&seasontype=2&week='+n+'&limit=100',{signal:AbortSignal.timeout(12000),credentials:'omit',redirect:'error'});
   if(!res.ok)throw Error('HTTP_'+res.status);
   const reader=res.body?.getReader();if(!reader)throw Error('BODY_MISSING');
   let bytes=0,body='';const decoder=new TextDecoder();
   try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
   const raw=JSON.parse(body),parsed=parseWeek(raw,{season,week:n});
   observations.push({week:n,observedAt:new Date(clock()).toISOString(),status:parsed.status,reason:parsed.reason??null,games:parsed.games.length,finalGames:parsed.games.filter(g=>g.state==='FINAL').length,scope:{season:raw?.season??null,week:raw?.week??null,eventSeason:raw?.events?.[0]?.season??null,eventWeek:raw?.events?.[0]?.week??null},bytes});
  }catch(e){observations.push({week:n,status:'SOURCE_UNAVAILABLE',reason:String(e.message).slice(0,120)});}
 }
 return {status:observations.every(x=>x.status==='REGULAR_WEEK_OBSERVED'&&x.finalGames===x.games)?'SOURCE_SCHEMA_OBSERVED':'SOURCE_NOT_VERIFIED',season,week,requests,observations,coverageVerified:false,liveAlignmentVerified:false,projection_enabled:false};
}
if(require.main===module)probe().then(r=>{console.log('NFL_CALENDAR_PROBE',JSON.stringify(r));if(r.status!=='SOURCE_SCHEMA_OBSERVED')process.exitCode=1;}).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={parseWeek,align,probe};
