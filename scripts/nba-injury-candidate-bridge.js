'use strict';
const {nbaInjurySchedule}=require('./nba-injury-schedule');
const {nbaInjuryCrosswalk}=require('./nba-injury-crosswalk');
// Internal candidate-only boundary. Caller must supply trusted fetch metadata;
// this module cannot authenticate a PDF or prove extraction independently.
function nbaInjuryCandidateBridge(candidate,schedule,context,roster,{fetchedAt,now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,snapshot:null});
 const a=candidate?.audit;
 if(a?.status!=='FORMAT_PROBE_ONLY'||!/^Injury-Report_\d{4}-\d{2}-\d{2}_\d{2}_\d{2}[AP]M\.pdf$/.test(a.filename||'')||!/^[a-f0-9]{64}$/.test(a.sha256||'')||!Number.isInteger(a.pages)||a.pages<1||a.pages>50||!Array.isArray(candidate.groups))return fail('AUDIT_UNVERIFIED');
 if(!Number.isInteger(a.matchup_markers)||a.matchup_markers<1||candidate.groups.some(g=>!g||!Array.isArray(g.entries)||typeof g.reportSubmitted!=='boolean'||(!g.reportSubmitted&&g.entries.length))||candidate.groups.reduce((n,g)=>n+g.entries.length,0)!==a.status_word_markers||candidate.groups.filter(g=>!g.reportSubmitted).length!==a.unsubmitted_markers)return fail('AUDIT_COUNTS_MISMATCH');
 const pairs=new Map();
 for(const g of candidate.groups){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(g.gameDate||'')||! /^(0[1-9]|1[0-2]):[0-5]\d$/.test(g.clockET||'')||! /^[A-Z]{3}$/.test(g.home||'')||! /^[A-Z]{3}$/.test(g.away||'')||g.home===g.away||![g.home,g.away].includes(g.team))return fail('INVALID_REPORT_GROUP');
  const key=JSON.stringify([g.gameDate,g.clockET,g.away,g.home]);
  if(!pairs.has(key))pairs.set(key,new Set());
  if(pairs.get(key).has(g.team))return fail('DUPLICATE_REPORT_GROUP');
  pairs.get(key).add(g.team);
 }
 if(pairs.size!==a.matchup_markers)return fail('AUDIT_COUNTS_MISMATCH');
 const completeGroups=candidate.groups.filter(g=>pairs.get(JSON.stringify([g.gameDate,g.clockET,g.away,g.home])).size===2);
 if(!completeGroups.some(g=>g.team===context?.team))return fail('INCOMPLETE_MATCHUP');
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true});
 // Resolve the report timestamp against the permitted freshness window.
 // This also rejects ambiguous fall-back DST times instead of guessing.
 const matches=[];
 if(!Number.isFinite(now)||typeof fetchedAt!=='string'||!fetchedAt.endsWith('Z')||!Number.isFinite(Date.parse(fetchedAt))||Date.parse(fetchedAt)>now||now-Date.parse(fetchedAt)>3600000)return fail('FETCH_TIME_UNVERIFIED');
 for(let t=Math.floor((now-3600000)/60000)*60000;t<=now;t+=60000){
  const p=Object.fromEntries(fmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));
  if(a.filename==='Injury-Report_'+p.year+'-'+p.month+'-'+p.day+'_'+p.hour+'_'+p.minute+p.dayPeriod+'.pdf'&&t<=Date.parse(fetchedAt)&&now-t<=3600000)matches.push(t);
 }
 if(matches.length!==1)return fail('REPORT_TIME_UNVERIFIED');
 if(schedule?.team!==context?.team||schedule?.fetchedAt!==context?.scheduleFetchedAt)return fail('SCHEDULE_CONTEXT_MISMATCH');
 const reconciled=nbaInjurySchedule({...candidate,groups:completeGroups},schedule,{now});
 if(reconciled.status!=='SCHEDULE_MATCHED_CANDIDATE')return fail(reconciled.reason);
 const group=reconciled.groups.find(g=>g.gameId===context?.game?.id);
 if(!group)return fail('SELECTED_GAME_MISSING');
 const result=nbaInjuryCrosswalk(context,roster,{provider:'NBA_OFFICIAL',extractionStatus:'COMPLETE',sourceUrl:'https://ak-static.cms.nba.com/referee/injury/'+a.filename,sha256:a.sha256,reportedAt:new Date(matches[0]).toISOString(),fetchedAt,groups:[group]},{now});
 return result.status==='CANDIDATE_MATCHED'?{...result,publicationEnabled:false}:result;
}
module.exports={nbaInjuryCandidateBridge};
