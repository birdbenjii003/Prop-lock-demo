'use strict';
const tz='America/New_York';
const dayFormat=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
const hourFormat=new Intl.DateTimeFormat('en-US',{timeZone:tz,hour:'2-digit',hourCycle:'h23'});
const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
function calendarInfo(date,start){
 const d=new Date(date+'T12:00:00Z');
 const weekday=Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date?days[d.getUTCDay()]:null;
 if(typeof start!=='string'||!Number.isFinite(Date.parse(start))||new Date(start).toISOString()!==start||dayFormat.format(new Date(start))!==date)return {weekday,timeBucket:null};
 const hour=Number(hourFormat.format(new Date(start)));return {weekday,timeBucket:hour<18?'daytime':'evening'};
}
function calendarSplits(rows,sample){
 const list=rows.map(r=>({r,...calendarInfo(r.date,r.start)}));
 return {byDay:Object.fromEntries(days.map(d=>[d,sample(list.filter(x=>x.weekday===d).map(x=>x.r))])),dayNight:{timezone:tz,eveningStarts:'18:00',kind:'SCHEDULED_START_EASTERN_NOT_VENUE_LOCAL',knownGames:list.filter(x=>x.timeBucket!==null).length,daytime:sample(list.filter(x=>x.timeBucket==='daytime').map(x=>x.r)),evening:sample(list.filter(x=>x.timeBucket==='evening').map(x=>x.r))},verifiedVenue:{neutral:sample(rows.filter(r=>r.neutralSite===true)),home:sample(rows.filter(r=>r.neutralSite===false&&r.venueSide==='home')),away:sample(rows.filter(r=>r.neutralSite===false&&r.venueSide==='away')),unknownGames:rows.filter(r=>typeof r.neutralSite!=='boolean').length}};
}
module.exports={calendarInfo,calendarSplits};
