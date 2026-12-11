'use strict';
const {TEAMS}=require('./mlb-coverage-collector.cjs');
const id=x=>Number.isSafeInteger(x)&&x>0;
const stamp=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const unavailable=reason=>({status:'UNAVAILABLE',reason,adjustment:null});
function selectGame(raw,{team,gameId=null,now,fetchedAt}={}){
 const fetched=stamp(fetchedAt);
 if(!TEAMS.includes(team)||!Number.isFinite(now)||!Number.isFinite(fetched)||fetched>now||now-fetched>30*60000)return unavailable('INVALID_OR_STALE_SCHEDULE');
 if(!Array.isArray(raw?.dates)||raw.dates.some(d=>!Array.isArray(d.games)))return unavailable('INVALID_SCHEDULE');
 const candidates=[];
 for(const d of raw.dates)for(const g of d.games){
  const home=g.teams?.home?.team?.id,away=g.teams?.away?.team?.id,start=stamp(g.gameDate);
  if(home!==team&&away!==team)continue;
  if(gameId!==null&&g.gamePk!==gameId)continue;
  if(g.gameType!=='R'||!['Preview'].includes(g.status?.abstractGameState)||!['S','P'].includes(g.status?.codedGameState)||!Number.isFinite(start)||start<=now||start-now>7*86400000)continue;
  if(!id(g.gamePk)||!TEAMS.includes(home)||!TEAMS.includes(away)||home===away||!/^\d{4}-\d{2}-\d{2}$/.test(g.officialDate))return unavailable('GAME_IDENTITY_CONFLICT');
  const side=home===team?'home':'away',oppSide=side==='home'?'away':'home';
  candidates.push({gameId:g.gamePk,date:g.officialDate,start:g.gameDate,home,away,team,opponent:home===team?away:home,venueId:id(g.venue?.id)?g.venue.id:null,probablePitcherId:id(g.teams[side].probablePitcher?.id)?g.teams[side].probablePitcher.id:null,opposingProbablePitcherId:id(g.teams[oppSide].probablePitcher?.id)?g.teams[oppSide].probablePitcher.id:null});
 }
 if(new Set(candidates.map(g=>g.gameId)).size!==candidates.length)return unavailable('DUPLICATE_GAME');
 candidates.sort((a,b)=>stamp(a.start)-stamp(b.start)||a.gameId-b.gameId);
 if(!candidates.length)return unavailable('NO_ELIGIBLE_UPCOMING_GAME');
 const first=candidates[0];
 if(gameId===null&&candidates.filter(g=>g.date===first.date).length>1)return unavailable('GAME_SELECTION_REQUIRED');
 return {status:'SCHEDULED_GAME',...first,fetchedAt,adjustment:null};
}
function pregame(feed,game,{now,fetchedAt,playerId,role}={}){
 const fetched=stamp(fetchedAt),d=feed?.gameData;
 if(game?.status!=='SCHEDULED_GAME'||!id(playerId)||!['BATTER','PITCHER'].includes(role)||!Number.isFinite(now)||!Number.isFinite(fetched)||fetched>now||now-fetched>15*60000||!Number.isFinite(stamp(game.fetchedAt))||stamp(game.fetchedAt)>now||now-stamp(game.fetchedAt)>30*60000||stamp(game.start)<=now)return unavailable('INVALID_OR_STALE_CONTEXT');
 if(feed?.gamePk!==game.gameId||d?.teams?.home?.id!==game.home||d?.teams?.away?.id!==game.away||d?.datetime?.officialDate!==game.date||stamp(d?.datetime?.dateTime)!==stamp(game.start)||d?.status?.abstractGameState!=='Preview'||!['S','P'].includes(d.status?.codedGameState))return unavailable('PREGAME_IDENTITY_OR_STATUS_CONFLICT');
 const side=game.home===game.team?'home':'away',other=side==='home'?'away':'home';
 const box=feed.liveData?.boxscore?.teams;
 function lineup(s){
  const t=box?.[s],team=game[s],order=t?.battingOrder;
  if(t?.team?.id!==team||!Array.isArray(order)||order.length!==9||new Set(order).size!==9||!order.every(i=>id(i)&&t.players?.['ID'+i]?.person?.id===i))return null;
  return order;
 }
 const own=lineup(side),opp=lineup(other);
 if(own&&opp&&own.some(i=>opp.includes(i)))return unavailable('LINEUP_IDENTITY_CONFLICT');
 const probable=s=>id(d.probablePitchers?.[s]?.id)?d.probablePitchers[s].id:null;
 const a=probable(side),b=probable(other);
 const conflict=(a!==null&&game.probablePitcherId!==null&&a!==game.probablePitcherId)||(b!==null&&game.opposingProbablePitcherId!==null&&b!==game.opposingProbablePitcherId);
 const venue=id(d.venue?.id)&&d.venue.id===game.venueId?d.venue.id:null;
 const weather=venue!==null?{condition:typeof d.weather?.condition==='string'?d.weather.condition:null,temp:typeof d.weather?.temp==='string'||Number.isFinite(d.weather?.temp)?d.weather.temp:null,wind:typeof d.weather?.wind==='string'?d.weather.wind:null}:null;
 return {status:'PREGAME_SOURCE_CONTEXT',gameId:game.gameId,team:game.team,opponent:game.opponent,fetchedAt,venueId:venue,weather,weatherKind:'SOURCE_REPORTED_NOT_FORECAST',lineupStatus:own?'SOURCE_LISTED_NOT_CONFIRMED':'UNKNOWN',opponentLineupStatus:opp?'SOURCE_LISTED_NOT_CONFIRMED':'UNKNOWN',battingOrder:role==='BATTER'&&own?.includes(playerId)?own.indexOf(playerId)+1:null,selectedAvailability:'UNKNOWN',probablePitcherId:conflict?null:a,opposingProbablePitcherId:conflict?null:b,probablePitcherConflict:!!conflict,selectedProbableStarter:role==='PITCHER'&&!conflict&&a!==null?a===playerId:null,adjustment:null,limitations:['Source-listed batting order is not a confirmed lineup.','Probable pitchers may change.','Weather metadata is not a verified forecast.','Missing players do not establish injury or inactivity.']};
}
module.exports={selectGame,pregame};
