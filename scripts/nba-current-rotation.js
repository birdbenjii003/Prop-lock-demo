'use strict';
(function(root){
const rotation=typeof module!=='undefined'?require('./nba-scenarios-rotation').nbaScenariosRotation:root.nbaCurrentRotationCore;
const extend=typeof module!=='undefined'?require('./nba-current-history').extend:root.nbaCurrentHistory.extend;
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
function analyze(profile,line,{context,schedule,roster,history,participation,now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,comparisons:[],projection_enabled:false});
 if(!Number.isFinite(now)||!Number.isFinite(line)||line<0||context?.status!=='MATCHED_SOURCE_CONTEXT'||context.playerKey!==profile?.playerKey||schedule?.provider!=='ESPN'||schedule.team!==context.team||schedule.fetchedAt!==context.scheduleFetchedAt||!Array.isArray(schedule.games)||roster?.provider!=='ESPN'||roster.fetchedAt!==context.rosterFetchedAt||!Array.isArray(roster.players)||!Array.isArray(history)||participation?.provider!=='ESPN'||participation.team!==context.team||!Array.isArray(participation.games))return fail('SOURCE_UNVERIFIED');
 if([schedule.fetchedAt,roster.fetchedAt].some(t=>!Number.isFinite(Date.parse(t))||Date.parse(t)>now||now-Date.parse(t)>3600000))return fail('SOURCE_STALE');
 const team=context.team,today=day(now),selected=profile.playerKey.slice(4);
 const finals=schedule.games.filter(g=>g.status==='FINAL'&&Date.parse(g.start)<now&&day(g.start)<today);
 const expected=new Map(finals.map(g=>[g.id,g]));
 if(expected.size!==finals.length||finals.some(g=>![g.home,g.away].includes(team)))return fail('SCHEDULE_CONFLICT');
 const observed=new Map();
 for(const g of participation.games){
  const match=expected.get(g.gameId);
  // Same-day completed games are deliberately excluded from the chronological audit.
  if(!match&&g.date===today)continue;
  if(!match||observed.has(g.gameId)||g.team!==team||g.status!=='FINAL'||g.date!==day(match.start)||!Array.isArray(g.players)||new Set(g.players.map(p=>p.id)).size!==g.players.length)return fail('PARTICIPATION_CONFLICT');
  observed.set(g.gameId,g);
 }
 const eligible=history.filter(r=>r.date<today);
 for(const r of eligible.filter(r=>r.playerId===selected)){
  const g=expected.get(r.gameId),p=observed.get(r.gameId)?.players.find(p=>p.id===selected);
  if(!g||r.date!==day(g.start)||r.opponent!==(g.home===team?g.away:g.home)||p?.participation!=='PLAYED'||Math.abs(p.minutes-r.minutes)>0.05)return fail('HISTORY_GAME_CONFLICT');
 }
 const ext=extend(profile,eligible,context,{now});
 if(ext.status==='UNAVAILABLE')return fail(ext.reason);
 const records=ext.profile.records.filter(r=>observed.has(r.gameId));
 const playedIds=new Set(records.map(r=>r.gameId));
 const missing=[],unknown=[],explicitAbsences=[];
 for(const g of finals){
  const box=observed.get(g.id),p=box?.players.find(p=>p.id===selected);
  if(!box)missing.push(g.id);
  else if(['DNP','INACTIVE'].includes(p?.participation)&&p.minutes===0)explicitAbsences.push(g.id);
  else if(p?.participation!=='PLAYED'||!playedIds.has(g.id))unknown.push(g.id);
 }
 const covered=finals.length-missing.length-unknown.length;
 const comparisons=[];
 if(new Set(roster.players.map(p=>p.id)).size!==roster.players.length||roster.players.some(p=>p.team!==team||typeof p.id!=='string'||!/^\d+$/.test(p.id)||typeof p.name!=='string'||!p.name.trim()))return fail('ROSTER_CONFLICT');
 for(const p of roster.players.filter(p=>p.id!==selected)){
  const e=rotation({...profile,records},p.id,{provider:'ESPN',team,games:[...observed.values()]},{asOf:today,team,line});
  comparisons.push({id:p.id,name:p.name,evidence:e,conflict:e.status==='DESCRIPTIVE_ROTATION_SPLITS'&&(e.withTeammate.average-line)*(e.withoutTeammate.average-line)<0});
 }
 return {status:'OBSERVED_CURRENT_ROTATION',coverage:{observedFinals:finals.length,covered,played:records.length,explicitAbsences:explicitAbsences.length,missing,unknown,allObservedAccountedFor:finals.length>0&&covered===finals.length,scheduleCompletenessVerified:false},comparisons,projection_enabled:false,automaticAdjustment:null};
}
if(typeof module!=='undefined')module.exports={analyze};else root.nbaCurrentRotation={analyze};
})(typeof window!=='undefined'?window:null);
