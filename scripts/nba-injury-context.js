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
