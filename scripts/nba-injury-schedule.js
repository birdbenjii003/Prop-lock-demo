'use strict';
// Candidate reconciliation only. No live publication or availability inference.
const TEAMS=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
function nbaInjurySchedule(candidate,schedule,{now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,groups:[]});
 const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
 const fresh=s=>iso(s)&&Date.parse(s)<=now&&now-Date.parse(s)<=3600000;
 if(!Number.isFinite(now)||candidate?.status!=='CANDIDATE_EXTRACTION'||candidate.method!=='PDF_CHARACTER_GEOMETRY'||!Array.isArray(candidate.groups))return fail('EXTRACTION_UNVERIFIED');
 if(schedule?.provider!=='ESPN'||!TEAMS.has(schedule.team)||!fresh(schedule.fetchedAt)||!Array.isArray(schedule.games))return fail('SCHEDULE_UNVERIFIED');
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true});
 const ids=new Set(),games=[];
 for(const g of schedule.games){
  if(typeof g?.id!=='string'||!/^\d+$/.test(g.id)||ids.has(g.id)||!iso(g.start)||!TEAMS.has(g.home)||!TEAMS.has(g.away)||g.home===g.away||![g.home,g.away].includes(schedule.team)||!['SCHEDULED','FINAL','POSTPONED','CANCELLED','IN_PROGRESS'].includes(g.status))return fail('INVALID_SCHEDULE');
  ids.add(g.id);
  const p=Object.fromEntries(fmt.formatToParts(new Date(g.start)).map(x=>[x.type,x.value]));
  games.push({...g,dateET:p.year+'-'+p.month+'-'+p.day,clockET:p.hour+':'+p.minute});
 }
 const groups=[],seen=new Set();
 for(const g of candidate.groups){
  if(g?.team!==schedule.team)continue;
  if(!TEAMS.has(g.home)||!TEAMS.has(g.away)||g.home===g.away||![g.home,g.away].includes(g.team)||typeof g.gameDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(g.gameDate)||typeof g.clockET!=='string'||!/^(0[1-9]|1[0-2]):[0-5]\d$/.test(g.clockET)||typeof g.reportSubmitted!=='boolean'||!Array.isArray(g.entries)||(!g.reportSubmitted&&g.entries.length))return fail('INVALID_REPORT_GROUP');
  const matches=games.filter(x=>x.home===g.home&&x.away===g.away&&x.dateET===g.gameDate&&x.clockET===g.clockET);
  if(matches.length!==1)return fail('GAME_MATCH_MISSING_OR_AMBIGUOUS');
  const game=matches[0];
  if(seen.has(game.id))return fail('DUPLICATE_REPORT_GROUP');
  seen.add(game.id);
  if(game.status!=='SCHEDULED'||Date.parse(game.start)<=now)return fail('GAME_NOT_UPCOMING');
  groups.push({...g,gameStart:game.start,gameId:game.id});
 }
 if(!groups.length)return fail('NO_TEAM_GROUP');
 return {status:'SCHEDULE_MATCHED_CANDIDATE',groups,scheduleFetchedAt:schedule.fetchedAt,limitations:['Schedule resolves report clock without AM/PM only when unique.','Report freshness, authenticity and athlete identity require separate gates.']};
}
if(typeof module!=='undefined')module.exports={nbaInjurySchedule};
