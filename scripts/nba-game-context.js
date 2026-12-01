'use strict';
const NBA_CONTEXT_TEAMS=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
function nbaGameContext(profile,roster,schedule,{now=Date.now()}={}){
 const unavailable=reason=>({status:'UNAVAILABLE',reason,playerKey:profile?.playerKey||null,game:null,projection_enabled:false});
 const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
 const fresh=s=>iso(s)&&Date.parse(s)<=now&&now-Date.parse(s)<=3600000;
 const name=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
 if(!Number.isFinite(now)||profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!name(profile.name))return unavailable('INVALID_PROFILE');
 if(roster?.provider!=='ESPN'||!fresh(roster.fetchedAt)||!Array.isArray(roster.players))return unavailable('ROSTER_UNAVAILABLE_OR_STALE');
 const id=profile.playerKey.slice(4),matches=roster.players.filter(p=>p?.id===id);
 if(matches.length!==1||!NBA_CONTEXT_TEAMS.has(matches[0].team)||name(matches[0].name)!==name(profile.name))return unavailable('CURRENT_IDENTITY_UNVERIFIED');
 const team=matches[0].team;
 if(schedule?.provider!=='ESPN'||!fresh(schedule.fetchedAt)||schedule.team!==team||!Array.isArray(schedule.games))return unavailable('SCHEDULE_UNAVAILABLE_OR_STALE');
 const ids=new Set(),games=[];
 for(const g of schedule.games){
  if(!g||typeof g.id!=='string'||!/^\d+$/.test(g.id)||ids.has(g.id)||!iso(g.start)||!NBA_CONTEXT_TEAMS.has(g.home)||!NBA_CONTEXT_TEAMS.has(g.away)||g.home===g.away||![g.home,g.away].includes(team)||!['SCHEDULED','FINAL','POSTPONED','CANCELLED','IN_PROGRESS'].includes(g.status))return unavailable('INVALID_SCHEDULE');
  ids.add(g.id);games.push(g);
 }
 const future=games.filter(g=>g.status==='SCHEDULED'&&Date.parse(g.start)>now&&Date.parse(g.start)<=now+14*86400000).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
 if(!future.length)return unavailable('NO_UPCOMING_GAME_IN_WINDOW');
 if(future.length>1&&future[0].start===future[1].start)return unavailable('AMBIGUOUS_UPCOMING_GAME');
 const g=future[0],home=g.home===team;
 return {status:'MATCHED_SOURCE_CONTEXT',playerKey:profile.playerKey,team,teamChanged:profile.team!==team,game:{id:g.id,start:g.start,opponent:home?g.away:g.home,venue:home?'HOME':'AWAY'},rosterFetchedAt:roster.fetchedAt,scheduleFetchedAt:schedule.fetchedAt,restDays:null,injury:null,pace:null,projection_enabled:false,limitations:['Source snapshots must be acquired separately.','Roster and schedule evidence does not confirm player availability.','Rest requires complete team schedule coverage and verified local game dates.']};
}
if(typeof module!=='undefined')module.exports={nbaGameContext};
