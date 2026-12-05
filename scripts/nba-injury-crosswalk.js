'use strict';
// Accept structured candidate rows only. PDF extraction and authenticity are separate gates.
function nbaInjuryCrosswalk(context,roster,report,{now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,snapshot:null});
 const canon=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
 const reportNames=s=>{
  if(typeof s!=='string')return [];
  const parts=s.split(',');
  return parts.length===2&&parts.every(p=>p.trim())?[...new Set([canon(parts[1]+' '+parts[0]),canon(parts[0]+' '+parts[1])])]:parts.length===1&&canon(s)?[canon(s)]:[];
 };
 const fresh=s=>typeof s==='string'&&/Z$/.test(s)&&Number.isFinite(Date.parse(s))&&Date.parse(s)<=now&&now-Date.parse(s)<=3600000;
 if(!Number.isFinite(now)||context?.status!=='MATCHED_SOURCE_CONTEXT'||!fresh(context.rosterFetchedAt)||!fresh(context.scheduleFetchedAt)||!/^\d+$/.test(context.game?.id||'')||!(Date.parse(context.game?.start)>now)||!['HOME','AWAY'].includes(context.game?.venue))return fail('CONTEXT_UNVERIFIED');
 const home=context.game.venue==='HOME'?context.team:context.game.opponent,away=context.game.venue==='AWAY'?context.team:context.game.opponent;
 if(!/^[A-Z]{3}$/.test(home||'')||!/^[A-Z]{3}$/.test(away||'')||home===away)return fail('CONTEXT_UNVERIFIED');
 if(roster?.provider!=='ESPN'||roster.fetchedAt!==context.rosterFetchedAt||!Array.isArray(roster.players))return fail('ROSTER_UNVERIFIED');
 const names=new Map(),ids=new Set();
 for(const p of roster.players){
  const n=canon(p?.name);
  if(!n||!/^\d+$/.test(p?.id||'')||typeof p.id!=='string'||ids.has(p.id)||p.team!==context.team)return fail('INVALID_ROSTER');
  ids.add(p.id);if(!names.has(n))names.set(n,[]);names.get(n).push(p);
 }
 const selectedId=typeof context.playerKey==='string'&&/^nba:\d+$/.test(context.playerKey)?context.playerKey.slice(4):null;
 if(!ids.has(selectedId))return fail('INVALID_ROSTER');
 if(report?.provider!=='NBA_OFFICIAL'||report.extractionStatus!=='COMPLETE'||!fresh(report.reportedAt)||!fresh(report.fetchedAt)||Date.parse(report.reportedAt)>Date.parse(report.fetchedAt)||!Array.isArray(report.groups)||!/^https:\/\/ak-static\.cms\.nba\.com\/referee\/injury\/Injury-Report_\d{4}-\d{2}-\d{2}_\d{2}_\d{2}[AP]M\.pdf$/.test(report.sourceUrl||'')||!/^[a-f0-9]{64}$/.test(report.sha256||''))return fail('REPORT_UNVERIFIED');
 const groups=report.groups.filter(g=>g?.team===context.team&&g.home===home&&g.away===away&&Date.parse(g.gameStart)===Date.parse(context.game.start));
 if(groups.length!==1)return fail('GAME_MATCH_MISSING_OR_AMBIGUOUS');
 const g=groups[0];
 if(g.reportSubmitted!==true||!Array.isArray(g.entries))return fail('TEAM_REPORT_NOT_SUBMITTED');
 const entries=[],seen=new Set();
 for(const row of g.entries){
  const candidates=[...new Map(reportNames(row?.name).flatMap(n=>names.get(n)||[]).map(p=>[p.id,p])).values()];
  if(candidates.length!==1||!['OUT','DOUBTFUL','QUESTIONABLE','PROBABLE','AVAILABLE'].includes(row?.status)){
   return {...fail('UNMATCHED_OR_AMBIGUOUS_ROW'),diagnostic:{
    team:context.team,gameId:context.game.id,sourceUrl:report.sourceUrl,
    reportName:typeof row?.name==='string'?row.name.slice(0,120):null,
    exactMatches:candidates.length,rosterSize:roster.players.length,
    rosterNames:roster.players.map(p=>p.name.slice(0,120)),
    statusRecognized:['OUT','DOUBTFUL','QUESTIONABLE','PROBABLE','AVAILABLE'].includes(row?.status)
   }};
  }
  const p=candidates[0];
  if(seen.has(p.id))return fail('DUPLICATE_PLAYER_ROW');
  seen.add(p.id);entries.push({playerId:p.id,name:p.name,status:row.status});
 }
 return {status:'CANDIDATE_MATCHED',snapshot:{provider:'NBA_OFFICIAL',gameId:context.game.id,team:context.team,opponent:context.game.opponent,gameStart:context.game.start,reportedAt:report.reportedAt,fetchedAt:report.fetchedAt,reportSubmitted:true,entries},provenance:{sourceUrl:report.sourceUrl,sha256:report.sha256},limitations:['Name and team match is not an independent NBA athlete ID crosswalk.','Provenance fields are caller-supplied; document extraction and authenticity are not established by this function.','Not enabled in the live interface.']};
}
if(typeof module!=='undefined')module.exports={nbaInjuryCrosswalk};
