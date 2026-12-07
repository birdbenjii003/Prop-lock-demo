// Generated from canonical NBA CommonJS modules; parity checked in CI.
(function(){'use strict';const modules={"./nba-scenarios":function(module,exports,require){
'use strict';
function nbaScenarios(profile,line,{asOf=null,customMinutes=null}={}){
 const empty={status:'UNAVAILABLE',projection_enabled:false,overProbability:null,underProbability:null,scenarios:[],range:null,requiredMinutes:null};
 const dateValid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!Array.isArray(profile.records)||!Number.isFinite(line)||line<0||(asOf!==null&&!dateValid(asOf))||(customMinutes!==null&&(!Number.isFinite(customMinutes)||customMinutes<0||customMinutes>48)))return empty;
 const seen=new Set();
 const rows=[];
 for(const r of profile.records){
  if(!r||!dateValid(r.date)||typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||!Number.isInteger(r.value)||r.value<0||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100)return empty;
  if(asOf!==null&&r.date>=asOf)continue;
  if(seen.has(r.gameId))return empty;
  seen.add(r.gameId);rows.push(r);
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
 const summary=a=>({games:a.length,average:a.length?a.reduce((s,r)=>s+r.value,0)/a.length:null,minutes:a.length?a.reduce((s,r)=>s+r.minutes,0)/a.length:null});
 const gaps={consecutiveDates:[],twoDayGap:[],threePlusDayGap:[]};
 for(let i=1;i<rows.length;i++){
  const days=(Date.parse(rows[i].date)-Date.parse(rows[i-1].date))/86400000;
  if(rows[i].team!==rows[i-1].team||days<=0)continue;
  gaps[days===1?'consecutiveDates':days===2?'twoDayGap':'threePlusDayGap'].push(rows[i]);
 }
 const appearanceGaps=Object.fromEntries(Object.entries(gaps).map(([k,a])=>[k,summary(a)]));
 const recent=rows.slice(-10),current=rows.slice(-5),base={...empty,appearanceGaps,latestDate:rows.at(-1)?.date||null,line,playerKey:profile.playerKey,stat:profile.stat,limitations:['Appearance gaps are not verified team rest days; missed games may distort them.','Injury, rotation, pace and game margin context not available.','Minute assumptions hold historical production per minute constant; no calibrated forecast.']};
 if(recent.length<5)return {...base,status:'INSUFFICIENT_HISTORY'};
 const rate=recent.reduce((s,r)=>s+r.value,0)/recent.reduce((s,r)=>s+r.minutes,0);
 const minutes=summary(current).minutes;
 const baseline=Math.min(48,minutes),clamp=v=>Math.max(0,Math.min(48,v));
 const assumptions=[['Reduced minutes',clamp(baseline-8)],['Recent minutes reference',baseline],['Increased minutes',clamp(baseline+6)]];
 if(customMinutes!==null)assumptions.push(['Custom minutes',customMinutes]);
 const scenarios=assumptions.map(([label,minutes])=>({label,minutes,estimate:minutes*rate,difference:minutes*rate-line,relation:minutes*rate>line?'ABOVE':minutes*rate<line?'BELOW':'EQUAL'}));
 const estimates=scenarios.slice(0,3).map(x=>x.estimate);
 return {...base,status:'ILLUSTRATIVE_NOT_CALIBRATED',rate,observedRecentMinutes:minutes,scenarios,range:{low:Math.min(...estimates),high:Math.max(...estimates)},requiredMinutes:rate>0?line/rate:null,strictAboveMinutes:rate>0?(Math.floor(line)+1)/rate:null,assumptionConflict:scenarios.some(x=>x.relation==='ABOVE')&&scenarios.some(x=>x.relation==='BELOW')};
}
if(typeof module!=='undefined')module.exports={nbaScenarios};

},
"./nba-game-context":function(module,exports,require){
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

},
"./nba-scenarios-injury":function(module,exports,require){
'use strict';
const {nbaScenarios}=require('./nba-scenarios');
const {nbaGameContext}=require('./nba-game-context');
const {nbaInjuryContext}=require('./nba-injury-context');
const {nbaInjuryCandidateBridge}=require('./nba-injury-candidate-bridge');
// Diagnostic research only. Revalidate raw source inputs at point of use.
function nbaScenariosInjury(profile,line,{candidate,schedule,context,roster,fetchedAt,profiles=[],opponentRoster=null,opponentSchedule=null,now=Date.now(),customMinutes=null}={}){
 const asOf=Number.isFinite(now)?new Date(now).toISOString().slice(0,10):null;
 const base=nbaScenarios(profile,line,{asOf,customMinutes});
 const unavailable=reason=>({...base,injury:{status:'UNAVAILABLE',reason},opponentInjury:{status:'UNAVAILABLE',reason:'PRIMARY_CONTEXT_UNVERIFIED'},injuryAdjustedRange:null,projection_enabled:false});
 if(base.status==='UNAVAILABLE'||!Number.isFinite(now))return unavailable('INVALID_RESEARCH_INPUT');
 const match=nbaInjuryCandidateBridge(candidate,schedule,context,roster,{fetchedAt,now});
 if(match.status!=='CANDIDATE_MATCHED'||match.publicationEnabled!==false)return unavailable(match.reason||'CANDIDATE_UNVERIFIED');
 const injury=nbaInjuryContext(profile,context,roster,match.snapshot,profiles,{now});
 if(injury.status!=='MATCHED_REPORT_CONTEXT')return unavailable(injury.reason);
 const opponentUnavailable=reason=>({status:'UNAVAILABLE',reason,players:[],matchupReview:false,automaticAdjustment:null});
 let opponentInjury=opponentUnavailable('OPPONENT_SOURCE_MISSING');
 if(opponentRoster&&opponentSchedule){
  const p=opponentRoster.players?.[0];
  if(p){
   const proxy={sport:'NBA',source:'historical',playerKey:'nba:'+p.id,name:p.name,team:p.team};
   const other=nbaGameContext(proxy,opponentRoster,opponentSchedule,{now});
   if(other.status!=='MATCHED_SOURCE_CONTEXT'||other.team!==context.game.opponent||other.game.id!==context.game.id||other.game.start!==context.game.start||other.game.opponent!==context.team||other.game.venue===(context.game.venue)){
    opponentInjury=opponentUnavailable('OPPONENT_GAME_UNVERIFIED');
   }else{
    const matched=nbaInjuryCandidateBridge(candidate,opponentSchedule,other,opponentRoster,{fetchedAt,now});
    if(matched.status!=='CANDIDATE_MATCHED'||matched.publicationEnabled!==false)opponentInjury=opponentUnavailable(matched.reason||'OPPONENT_REPORT_UNVERIFIED');
    else{
     const evidence=nbaInjuryContext(proxy,other,opponentRoster,matched.snapshot,profiles,{now});
     if(evidence.status!=='MATCHED_REPORT_CONTEXT')opponentInjury=opponentUnavailable(evidence.reason);
     else{
      // Include the roster anchor itself; it is not the selected research player.
      const workloadById=new Map(evidence.teammates.map(e=>[e.playerId,e.historicalWorkload]));
      const players=matched.snapshot.entries.map(e=>({...e,historicalWorkload:workloadById.get(e.playerId)??null}));
      opponentInjury={status:'MATCHED_REPORT_CONTEXT',team:other.team,gameId:other.game.id,reportedAt:matched.snapshot.reportedAt,players,matchupReview:players.some(e=>['OUT','DOUBTFUL','QUESTIONABLE'].includes(e.status)),automaticAdjustment:null};
     }
    }
   }
  }else opponentInjury=opponentUnavailable('OPPONENT_ROSTER_UNVERIFIED');
 }
 const flags=[];
 if(injury.selectedStatus==='OUT')flags.push('SELECTED_PLAYER_OUT');
 else if(injury.availabilityConcern)flags.push('SELECTED_AVAILABILITY_UNCERTAIN');
 if(injury.rotationReview)flags.push('TEAM_ROTATION_REVIEW');
 if(injury.selectedStatus===null)flags.push('SELECTED_STATUS_NOT_LISTED');
 if(opponentInjury.matchupReview)flags.push('OPPONENT_ROTATION_REVIEW');
 return {...base,injury,opponentInjury,flags,injuryAdjustedRange:null,projection_enabled:false,
  conditionalEstimatesUsable:injury.selectedStatus!=='OUT'&&base.status==='ILLUSTRATIVE_NOT_CALIBRATED',
  limitations:[...(base.limitations||[]).filter(x=>x!=='Injury, rotation, pace and game margin context not available.'),'Injury context is candidate-only; pace and game margin remain unavailable.','No automatic transfer of teammate minutes or usage.','Opponent absences are review signals, not evidence of a numerical or directional effect.']};
}
module.exports={nbaScenariosInjury};

},
"./nba-injury-context":function(module,exports,require){
'use strict';
// Normalized game-specific reports only; provider acquisition is separate.
function nbaInjuryContext(profile,context,roster,snapshot,profiles=[],{now=Date.now()}={}){
 const unavailable=reason=>({status:'UNAVAILABLE',reason,selectedStatus:null,teammates:[],automaticMinutesAdjustment:null,projection_enabled:false});
 const id=profile?.playerKey?.slice(4),name=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
 const fresh=s=>typeof s==='string'&&/Z$/.test(s)&&Number.isFinite(Date.parse(s))&&Date.parse(s)<=now&&now-Date.parse(s)<=3600000;
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||context?.status!=='MATCHED_SOURCE_CONTEXT'||context.playerKey!==profile.playerKey||!fresh(context.rosterFetchedAt)||!fresh(context.scheduleFetchedAt)||!(Date.parse(context.game?.start)>now))return unavailable('GAME_CONTEXT_UNVERIFIED');
 if(roster?.provider!=='ESPN'||roster.fetchedAt!==context.rosterFetchedAt||!Array.isArray(roster.players))return unavailable('ROSTER_UNVERIFIED');
 const members=new Map();
 for(const p of roster.players){
  if(typeof p?.id!=='string'||!/^\d+$/.test(p.id)||!name(p.name)||members.has(p.id)||p.team!==context.team)return unavailable('INVALID_ROSTER');
  members.set(p.id,p);
 }
 if(!members.has(id)||name(members.get(id).name)!==name(profile.name))return unavailable('PLAYER_IDENTITY_UNVERIFIED');
 if(snapshot?.provider!=='NBA_OFFICIAL'||snapshot.gameId!==context.game.id||snapshot.team!==context.team||snapshot.opponent!==context.game.opponent||snapshot.gameStart!==context.game.start||!fresh(snapshot.fetchedAt)||!fresh(snapshot.reportedAt)||Date.parse(snapshot.reportedAt)>Date.parse(snapshot.fetchedAt)||!Array.isArray(snapshot.entries)||snapshot.reportSubmitted!==true)return unavailable('REPORT_UNAVAILABLE_OR_STALE');
 const accepted=new Map();
 for(const e of snapshot.entries){
  if(!e||!members.has(e.playerId)||accepted.has(e.playerId)||name(e.name)!==name(members.get(e.playerId).name)||!['OUT','DOUBTFUL','QUESTIONABLE','PROBABLE','AVAILABLE'].includes(e.status))return unavailable('REPORT_IDENTITY_OR_STATUS_UNVERIFIED');
  accepted.set(e.playerId,e);
 }
 const workload=playerId=>{
  // One points profile per player: minutes are shared across stat categories.
  const candidates=profiles.filter(p=>p?.sport==='NBA'&&p.source==='historical'&&p.playerKey==='nba:'+playerId&&p.stat==='Points'&&name(p.name)===name(members.get(playerId).name));
  if(candidates.length!==1||!Array.isArray(candidates[0].records))return null;
  const rows=candidates[0].records,seen=new Set(),valid=[];
  for(const r of rows){
   if(!r||typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||seen.has(r.gameId)||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100)return null;
   seen.add(r.gameId);
   if(r.team===context.team&&r.date<context.game.start.slice(0,10)&&Date.parse(r.date)<now)valid.push(r);
  }
  valid.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
  const recent=valid.slice(-10);
  return recent.length>=5?{games:recent.length,averageMinutes:recent.reduce((s,r)=>s+r.minutes,0)/recent.length,latestDate:recent.at(-1).date}:null;
 };
 const teammates=[...accepted.values()].filter(e=>e.playerId!==id).map(e=>({playerId:e.playerId,name:members.get(e.playerId).name,status:e.status,historicalWorkload:workload(e.playerId)}));
 const selectedStatus=accepted.get(id)?.status||null;
 return {status:'MATCHED_REPORT_CONTEXT',selectedStatus,availabilityConcern:['OUT','DOUBTFUL','QUESTIONABLE'].includes(selectedStatus),teammates,rotationReview:teammates.some(e=>['OUT','DOUBTFUL','QUESTIONABLE'].includes(e.status)),reportedAt:snapshot.reportedAt,fetchedAt:snapshot.fetchedAt,automaticMinutesAdjustment:null,projection_enabled:false,limitations:['Unlisted players are not assumed available.','Historical teammate minutes are not transferable minutes or usage.','Report source and game crosswalk require separate validation.']};
}
if(typeof module!=='undefined')module.exports={nbaInjuryContext};

},
"./nba-injury-candidate-bridge":function(module,exports,require){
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

},
"./nba-injury-schedule":function(module,exports,require){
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

},
"./nba-injury-crosswalk":function(module,exports,require){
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

},
"./nba-scenarios-conditions":function(module,exports,require){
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

},
"./nba-scenarios-rotation":function(module,exports,require){
'use strict';
// Descriptive comparisons only. Absence is never inferred from missing box-score rows.
function nbaScenariosRotation(profile,teammateId,dataset,{asOf,team,minGames=5,line=null}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,withTeammate:null,withoutTeammate:null,delta:null,projection_enabled:false});
 const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const id=x=>typeof x==='string'&&/^\d+$/.test(x);
 const teams=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
 const selected=profile?.playerKey?.slice(4);
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!id(teammateId)||teammateId===selected||!teams.has(team)||!date(asOf)||!Number.isInteger(minGames)||minGames<5||!Array.isArray(profile.records)||!(line===null||(Number.isFinite(line)&&line>=0)))return fail('INVALID_RESEARCH_INPUT');
 if(dataset?.provider!=='ESPN'||dataset.team!==team||!Array.isArray(dataset.games))return fail('PARTICIPATION_SOURCE_MISSING');
 const records=new Map();
 for(const r of profile.records){
  if(!r||!id(r.gameId)||!date(r.date)||records.has(r.gameId)||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100||!Number.isInteger(r.value)||r.value<0)return fail('INVALID_PLAYER_HISTORY');
  records.set(r.gameId,r);
 }
 const seen=new Set(),withRows=[],withoutRows=[];
 let excluded=0;
 for(const g of dataset.games){
  if(!g||!id(g.gameId)||seen.has(g.gameId)||!date(g.date)||g.team!==team||g.status!=='FINAL'||!Array.isArray(g.players))return fail('INVALID_GAME_EVIDENCE');
  seen.add(g.gameId);
  if(g.date>=asOf)continue;
  const members=new Map();
  for(const p of g.players){
   if(!p||!id(p.id)||members.has(p.id)||!['PLAYED','DNP','INACTIVE','UNKNOWN'].includes(p.participation))return fail('INVALID_PARTICIPATION');
   if(p.participation==='PLAYED'&&(!Number.isFinite(p.minutes)||p.minutes<=0||p.minutes>100))return fail('INVALID_MINUTES');
   if(['DNP','INACTIVE'].includes(p.participation)&&p.minutes!==0)return fail('INVALID_ABSENCE');
   members.set(p.id,p);
  }
  const r=records.get(g.gameId),p=members.get(selected),t=members.get(teammateId);
  if(!r||r.team!==team||!p||p.participation!=='PLAYED'||!t||t.participation==='UNKNOWN'){excluded++;continue;}
  if(r.date!==g.date||Math.abs(r.minutes-p.minutes)>0.05)return fail('PLAYER_GAME_CONFLICT');
  if(!['fga','fta','tov'].every(k=>Number.isInteger(p[k])&&p[k]>=0&&p[k]<=100))return fail('OPPORTUNITY_FIELDS_INVALID');
  const row={...r,fga:p.fga,fta:p.fta,tov:p.tov};
  (t.participation==='PLAYED'?withRows:withoutRows).push(row);
 }
 const summary=rows=>{
  const n=rows.length,sum=k=>rows.reduce((a,r)=>a+r[k],0);
  if(!n)return {games:0};
  return {games:n,average:sum('value')/n,averageMinutes:sum('minutes')/n,averageFGA:sum('fga')/n,averageFTA:sum('fta')/n,averageTOV:sum('tov')/n,productionPerMinute:sum('value')/sum('minutes'),shotAttemptsPerMinute:sum('fga')/sum('minutes'),aboveLineRate:line===null?null:rows.filter(r=>r.value>line).length/n};
 };
 const a=summary(withRows),b=summary(withoutRows);
 const enough=a.games>=minGames&&b.games>=minGames;
 const delta=enough?Object.fromEntries(['average','averageMinutes','averageFGA','averageFTA','averageTOV','productionPerMinute','shotAttemptsPerMinute'].map(k=>[k,b[k]-a[k]])):null;
 return {status:enough?'DESCRIPTIVE_ROTATION_SPLITS':'INSUFFICIENT_COMPARISON_SAMPLE',team,teammateId,asOf,withTeammate:a,withoutTeammate:b,excludedGames:excluded,delta,projection_enabled:false,automaticAdjustment:null,limitations:['Caller-supplied historical participation dataset requires separate acquisition verification.','Explicit DNP or inactive status is not necessarily injury-related.','Comparisons are observational and may reflect opponent, role or other lineup changes.','Shot attempts per minute is not official usage percentage.']};
}
module.exports={nbaScenariosRotation};

},
"./nba-scenarios-calibration":function(module,exports,require){
'use strict';
// Historical interval audit, not a validated live forecast.
function nbaScenariosCalibration(profile,line,{asOf,team}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,range:null,projection_enabled:false,overProbability:null,underProbability:null});
 const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!Array.isArray(profile.records)||!date(asOf)||!('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' ').includes(team))||!Number.isFinite(line)||line<0)return fail('INVALID_INPUT');
 const seen=new Set(),dates=new Set(),rows=[];
 for(const r of profile.records){
  if(!r||!date(r.date))return fail('INVALID_DATE');
  if(r.date>=asOf)continue;
  if(typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||seen.has(r.gameId)||dates.has(r.date)||!Number.isInteger(r.value)||r.value<0||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100)return fail('INVALID_HISTORY');
  seen.add(r.gameId);dates.add(r.date);rows.push(r);
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date));
 // Do not blend separated stints after trades or a return to a former team.
 const lastOther=rows.reduce((last,r,i)=>r.team!==team?i:last,-1);
 rows.splice(0,lastOther+1);
 // Use only preceding appearances to predict each target. No actual target minutes.
 const predict=prior=>{
  const last=prior.slice(-10),sum=k=>last.reduce((a,r)=>a+r[k],0);
  const mins=prior.slice(-5).reduce((a,r)=>a+r.minutes,0)/5;
  return sum('value')/sum('minutes')*Math.min(48,mins);
 };
 if(rows.length<50)return {...fail('INSUFFICIENT_HISTORY'),games:rows.length,minimumGames:50};
 const errors=[];
 for(let i=10;i<rows.length;i++)errors.push({date:rows[i].date,actual:rows[i].value,estimate:predict(rows.slice(0,i))});
 // Freeze residual width before the final 20-game evaluation block.
 const calibration=errors.slice(0,-20),holdout=errors.slice(-20);
 const residuals=calibration.map(r=>Math.abs(r.actual-r.estimate)).sort((a,b)=>a-b);
 const rank=Math.ceil((residuals.length+1)*0.8);
 const width=residuals[rank-1];
 const interval=estimate=>({low:Math.max(0,Math.floor(estimate-width)),high:Math.ceil(estimate+width)});
 const audit=holdout.map(r=>{const bounds=interval(r.estimate);return {...r,...bounds,covered:r.actual>=bounds.low&&r.actual<=bounds.high};});
 const covered=audit.filter(r=>r.covered).length;
 const estimate=predict(rows),range=interval(estimate);
 return {status:'HISTORICAL_INTERVAL_AUDIT',playerKey:profile.playerKey,stat:profile.stat,team,asOf,line,games:rows.length,estimate,range,targetCoverage:0.8,calibrationGames:calibration.length,holdoutGames:audit.length,holdoutCovered:covered,observedCoverage:covered/audit.length,meanAbsoluteError:audit.reduce((a,r)=>a+Math.abs(r.actual-r.estimate),0)/audit.length,holdout:audit,relation:range.low>line?'ENTIRELY_ABOVE':range.high<line?'ENTIRELY_BELOW':'TOUCHES_OR_CROSSES',projection_enabled:false,overProbability:null,underProbability:null,scenarioAdjustedRange:null,limitations:['Chronological historical audit of played games only; no DNP probability.','80% is a target, not guaranteed future coverage; temporal dependence and role changes may invalidate it.','No injury, rest, pace or rotation adjustment has been calibrated.','Historical source completeness and live deployment remain unverified.']};
}
module.exports={nbaScenariosCalibration};

},
"./nba-scenarios-combined":function(module,exports,require){
'use strict';
const {nbaScenarios}=require('./nba-scenarios');
const {nbaGameContext}=require('./nba-game-context');
const {nbaScenariosInjury}=require('./nba-scenarios-injury');
const {nbaScenariosConditions}=require('./nba-scenarios-conditions');
const {nbaScenariosRotation}=require('./nba-scenarios-rotation');
const {nbaScenariosCalibration}=require('./nba-scenarios-calibration');
function nbaScenariosCombined(profile,line,{now=Date.now(),roster,schedule,candidate,fetchedAt,profiles=[],opponentRoster,opponentSchedule,teamPace,opponentPace,participation,customMinutes=null}={}){
 const disabled={projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null};
 const fail=reason=>({status:'UNAVAILABLE',reason,...disabled});
 if(!Number.isFinite(now)||Math.abs(now)>8.64e15)return fail('INVALID_CLOCK');
 const asOf=new Date(now).toISOString().slice(0,10);
 const baseline=nbaScenarios(profile,line,{asOf,customMinutes});
 if(baseline.status==='UNAVAILABLE')return fail('INVALID_RESEARCH_INPUT');
 const context=nbaGameContext(profile,roster,schedule,{now});
 const available=context.status==='MATCHED_SOURCE_CONTEXT';
 const unavailable=reason=>({status:'UNAVAILABLE',reason});
 const injuries=available?nbaScenariosInjury(profile,line,{now,roster,schedule,context,candidate,fetchedAt,profiles,opponentRoster,opponentSchedule,customMinutes}):null;
 const conditions=available?nbaScenariosConditions(context,{now,schedule,opponentSchedule,teamPace,opponentPace}):unavailable('GAME_CONTEXT_UNVERIFIED');
 const calibration=available?nbaScenariosCalibration(profile,line,{asOf,team:context.team}):unavailable('GAME_CONTEXT_UNVERIFIED');
 const rotation=(injuries?.injury?.teammates||[]).filter(p=>['OUT','DOUBTFUL','QUESTIONABLE'].includes(p.status)).map(p=>({playerId:p.playerId,currentStatus:p.status,evidence:nbaScenariosRotation(profile,p.playerId,participation,{asOf,team:context.team,line})}));
 const flags=new Set(injuries?.flags||[]);
 const alternatives=[];
 if(baseline.assumptionConflict)flags.add('MINUTES_ASSUMPTIONS_CROSS_LINE');
 if(calibration.relation==='TOUCHES_OR_CROSSES')flags.add('HISTORICAL_INTERVAL_TOUCHES_OR_CROSSES_LINE');
 if(calibration.status==='HISTORICAL_INTERVAL_AUDIT'&&calibration.observedCoverage<calibration.targetCoverage)flags.add('HISTORICAL_COVERAGE_BELOW_TARGET');
 for(const r of rotation){
  const e=r.evidence;
  if(e.status!=='DESCRIPTIVE_ROTATION_SPLITS')continue;
  const a=e.withTeammate.average,b=e.withoutTeammate.average;
  alternatives.push({type:'OBSERVED_COHORT_MEANS',playerId:r.playerId,currentStatus:r.currentStatus,withTeammate:a,withoutTeammate:b,withGames:e.withTeammate.games,withoutGames:e.withoutTeammate.games});
  if((a-line)*(b-line)<0)flags.add('ROTATION_COHORTS_ON_OPPOSITE_SIDES');
 }
 const injury=injuries?.injury||unavailable('GAME_CONTEXT_UNVERIFIED');
 const opponentInjury=injuries?.opponentInjury||unavailable('GAME_CONTEXT_UNVERIFIED');
 const missing=[];
 if(!available)missing.push('GAME_CONTEXT');
 if(injury.status!=='MATCHED_REPORT_CONTEXT')missing.push('PLAYER_TEAM_INJURIES');
 if(opponentInjury.status!=='MATCHED_REPORT_CONTEXT')missing.push('OPPONENT_INJURIES');
 for(const k of ['teamRest','opponentRest','teamPace','opponentPace'])if(!conditions[k]||conditions[k].status==='UNAVAILABLE')missing.push(k);
 if(calibration.status!=='HISTORICAL_INTERVAL_AUDIT')missing.push('HISTORICAL_INTERVAL');
 if(rotation.some(r=>r.evidence.status!=='DESCRIPTIVE_ROTATION_SPLITS'))missing.push('ROTATION_HISTORY');
 const out=injury.selectedStatus==='OUT';
 return {status:out?'PLAYER_OUT':available?'DESCRIPTIVE_COMBINED_EVIDENCE':'HISTORICAL_ONLY',asOf,line,context,baseline,injury,opponentInjury,conditions,calibration,rotation,flags:[...flags],alternatives,missing,conditionalEstimatesUsable:available&&injury.status==='MATCHED_REPORT_CONTEXT'&&!out&&baseline.status==='ILLUSTRATIVE_NOT_CALIBRATED',...disabled,limitations:['Historical intervals are baseline-only, not condition-adjusted.','Historical cohort averages are not forecasts or causal effects.','Source acquisition, coverage and live publication require separate validation.']};
}
module.exports={nbaScenariosCombined};

}};const cache={};function require(id){if(cache[id])return cache[id].exports;if(!Object.hasOwn(modules,id))throw Error('Unknown module '+id);const m={exports:{}};cache[id]=m;modules[id](m,m.exports,require);return m.exports;}window.nbaScenariosCombined=require('./nba-scenarios-combined').nbaScenariosCombined;})();
