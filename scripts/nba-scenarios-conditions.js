'use strict';
const TEAMS=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(s)&&Number.isFinite(Date.parse(s));
const fresh=(s,now)=>iso(s)&&Date.parse(s)<=now&&now-Date.parse(s)<=3600000;
const validGame=g=>g&&typeof g.id==='string'&&/^\d+$/.test(g.id)&&iso(g.start)&&TEAMS.has(g.home)&&TEAMS.has(g.away)&&g.home!==g.away&&['SCHEDULED','FINAL','POSTPONED','CANCELLED','IN_PROGRESS'].includes(g.status);
const dayET=s=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));
const unavailable=reason=>({status:'UNAVAILABLE',reason});
function scheduleEvidence(schedule,team,game,home,away,now){
 if(schedule?.provider!=='ESPN'||schedule.team!==team||!fresh(schedule.fetchedAt,now)||!Array.isArray(schedule.games))return unavailable('SCHEDULE_MISSING_OR_STALE');
 const seen=new Set();
 for(const g of schedule.games){if(!validGame(g)||seen.has(g.id)||![g.home,g.away].includes(team))return unavailable('INVALID_SCHEDULE');seen.add(g.id);}
 const target=schedule.games.find(g=>g.id===game.id);
 if(!target||target.start!==game.start||target.home!==home||target.away!==away||target.status!=='SCHEDULED')return unavailable('TARGET_GAME_MISMATCH');
 const earlier=schedule.games.filter(g=>Date.parse(g.start)<Date.parse(target.start)).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
 const previous=earlier.find(g=>g.status==='FINAL');
 if(!previous||Date.parse(previous.start)>=now)return unavailable('PREVIOUS_FINAL_MISSING');
 if(earlier.some(g=>Date.parse(g.start)>=Date.parse(previous.start)&&g.id!==previous.id&&!['POSTPONED','CANCELLED'].includes(g.status)))return unavailable('INTERVENING_GAME_UNRESOLVED');
 const days=(Date.parse(dayET(target.start))-Date.parse(dayET(previous.start)))/86400000;
 if(!Number.isInteger(days)||days<1||days>14)return unavailable('UNSUPPORTED_DATE_GAP');
 return {status:'SCHEDULE_OBSERVED',previousGameId:previous.id,previousStart:previous.start,gameDateGapET:days,daysBetweenGames:days-1,backToBack:days===1,tipoffGapHours:(Date.parse(target.start)-Date.parse(previous.start))/3600000,coverageVerified:false};
}
// Input is a normalized historical box-score dataset; source acquisition and
// completeness must be established separately. No estimate of future pace.
function paceEvidence(dataset,team,schedule,game,now){
 if(!dataset||dataset.provider!=='ESPN'||dataset.team!==team||!fresh(dataset.fetchedAt,now)||!Array.isArray(dataset.games)||!Array.isArray(schedule?.games))return unavailable('PACE_SOURCE_MISSING_OR_STALE');
 const finals=schedule.games.filter(g=>g.status==='FINAL'&&Date.parse(g.start)<now&&Date.parse(g.start)<Date.parse(game.start)).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).slice(0,10);
 const rows=new Map();
 const statsOk=s=>s&&['fga','fta','orb','tov'].every(k=>Number.isInteger(s[k])&&s[k]>=0&&s[k]<=250)&&s.fga>0&&s.orb<=s.fga;
 for(const r of dataset.games){
  if(!r||typeof r.gameId!=='string'||rows.has(r.gameId)||!Number.isInteger(r.periods)||r.periods<4||r.periods>10||!statsOk(r.homeStats)||!statsOk(r.awayStats))return unavailable('INVALID_PACE_RECORD');
  const match=schedule.games.find(g=>g.id===r.gameId);
  if(!match||match.status!=='FINAL'||match.home!==r.home||match.away!==r.away||match.start!==r.start||Date.parse(match.start)>=now)return unavailable('PACE_GAME_MISMATCH');
  const possessions=s=>s.fga+0.44*s.fta-s.orb+s.tov;
  const value=(possessions(r.homeStats)+possessions(r.awayStats))/2*48/(48+5*(r.periods-4));
  if(value<50||value>160)return unavailable('IMPLAUSIBLE_POSSESSIONS');
  rows.set(r.gameId,value);
 }
 const values=finals.map(g=>rows.get(g.id)).filter(v=>v!==undefined);
 if(finals.length<5||values.length!==finals.length)return unavailable('INSUFFICIENT_RECENT_PACE_COVERAGE');
 return {status:'HISTORICAL_ESTIMATE',games:values.length,averagePossessionsPer48:values.reduce((a,b)=>a+b,0)/values.length,low:Math.min(...values),high:Math.max(...values),method:'AVERAGED_BOX_SCORE_POSSESSIONS_PER_48',sourceAcquisitionVerified:false};
}
function nbaScenariosConditions(context,{schedule,opponentSchedule,teamPace,opponentPace,now=Date.now()}={}){
 const empty=reason=>({status:'UNAVAILABLE',reason,teamRest:null,opponentRest:null,restAdvantageDays:null,teamPace:null,opponentPace:null,paceAdjustment:null,projection_enabled:false});
 const g=context?.game;
 if(!Number.isFinite(now)||context?.status!=='MATCHED_SOURCE_CONTEXT'||!TEAMS.has(context.team)||!TEAMS.has(g?.opponent)||context.team===g.opponent||!['HOME','AWAY'].includes(g.venue)||!iso(g.start)||Date.parse(g.start)<=now||typeof g.id!=='string'||!/^\d+$/.test(g.id)||schedule?.fetchedAt!==context.scheduleFetchedAt)return empty('CONTEXT_UNVERIFIED');
 const home=g.venue==='HOME'?context.team:g.opponent,away=g.venue==='HOME'?g.opponent:context.team;
 const teamRest=scheduleEvidence(schedule,context.team,g,home,away,now),opponentRest=scheduleEvidence(opponentSchedule,g.opponent,g,home,away,now);
 const teamValid=teamRest.status==='SCHEDULE_OBSERVED',oppValid=opponentRest.status==='SCHEDULE_OBSERVED';
 return {status:teamValid||oppValid?'DESCRIPTIVE_CONDITIONS':'UNAVAILABLE',teamRest,opponentRest,restAdvantageDays:teamValid&&oppValid?teamRest.daysBetweenGames-opponentRest.daysBetweenGames:null,teamPace:teamValid?paceEvidence(teamPace,context.team,schedule,g,now):unavailable('SCHEDULE_UNVERIFIED'),opponentPace:oppValid?paceEvidence(opponentPace,g.opponent,opponentSchedule,g,now):unavailable('SCHEDULE_UNVERIFIED'),paceAdjustment:null,projection_enabled:false,limitations:['Calendar gaps use Eastern time and observed scheduled games; schedule completeness and arena-local dates are not independently verified.','Pace is a historical box-score estimate, not a future possession forecast.','No numerical prop adjustment is enabled.']};
}
module.exports={nbaScenariosConditions};
