'use strict';
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const final=s=>s?.type?.name==='STATUS_FINAL'&&s.type.completed===true;
const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false});
function sides(c){
 if(!Array.isArray(c)||c.length!==2)return null;
 const h=c.filter(x=>x.homeAway==='home'),a=c.filter(x=>x.homeAway==='away');
 if(h.length!==1||a.length!==1||!id(h[0].team?.id)||!id(a[0].team?.id)||h[0].team.id===a[0].team.id)return null;
 return {home:h[0].team.id,away:a[0].team.id};
}
function schedule(raw,{asOf,now=Date.now()}={}){
 if(!date(asOf)||!Array.isArray(raw?.events))return fail('INVALID_SCOREBOARD');
 const games=[],withheld=[],seen=new Set();
 for(const e of raw.events){
  if(!id(e?.id)||seen.has(e.id))return fail('EVENT_IDENTITY_CONFLICT');seen.add(e.id);
  if(!final(e.status))continue;
  const c=Array.isArray(e.competitions)&&e.competitions.length===1?e.competitions[0]:null,side=sides(c?.competitors),start=Date.parse(e.date);
  if(!side||c.id!==e.id||!final(c.status)||!Number.isFinite(start)||start>=now||Date.parse(c.date)!==start||day(start)!==asOf){withheld.push({gameId:e.id,reason:'FINAL_EVENT_UNVERIFIED'});continue;}
  games.push({id:e.id,date:asOf,start:new Date(start).toISOString(),...side,status:'FINAL',neutralSite:typeof c.neutralSite==='boolean'?c.neutralSite:null});
 }
 return {status:'BOUNDED_SCHEDULE',games,withheld,coverageVerified:false,projection_enabled:false};
}
function inspect(raw,game,{now=Date.now()}={}){
 if(!id(game?.id)||!date(game.date)||!id(game.home)||!id(game.away)||game.home===game.away||game.status!=='FINAL'||!Number.isFinite(Date.parse(game.start))||Date.parse(game.start)>=now||day(Date.parse(game.start))!==game.date)return fail('SCHEDULE_GAME_UNVERIFIED');
 const h=raw?.header,c=Array.isArray(h?.competitions)&&h.competitions.length===1?h.competitions[0]:null,side=sides(c?.competitors);
 if(h?.id!==game.id||c?.id!==game.id||!final(c?.status)||Date.parse(c?.date)!==Date.parse(game.start)||!side||side.home!==game.home||side.away!==game.away)return fail('BOX_IDENTITY_MISMATCH');
 const p=raw?.boxscore?.players;if(!Array.isArray(p)||p.length!==2)return fail('PLAYER_BOX_SHAPE_INVALID');
 const signatures=[],players=new Map(),withheld=[];
 for(const team of [game.home,game.away]){
  const g=p.filter(x=>x.team?.id===team);if(g.length!==1||!Array.isArray(g[0].statistics)||!g[0].statistics.length)return fail('PLAYER_TEAM_MISMATCH');
  const categories=new Set();
  for(const s of g[0].statistics){
   if(typeof s.name!=='string'||!s.name.trim()||categories.has(s.name)||!Array.isArray(s.keys)||!s.keys.length||s.keys.some(x=>typeof x!=='string')||new Set(s.keys).size!==s.keys.length||!Array.isArray(s.athletes)){withheld.push({team,category:s.name??null,reason:'CATEGORY_SCHEMA_UNVERIFIED'});continue;}
   categories.add(s.name);const seen=new Set();let valid=0,invalid=0;const samples=[];
   for(const a of s.athletes){
    const k=a.athlete?.id;if(!id(k)||seen.has(k)||!Array.isArray(a.stats)||a.stats.length!==s.keys.length||a.stats.some(x=>typeof x!=='string'&&typeof x!=='number')){invalid++;continue;}seen.add(k);
    if(players.has(k)&&players.get(k)!==team)return fail('CROSS_TEAM_PLAYER_IDENTITY_CONFLICT');
    players.set(k,team);valid++;if(samples.length<2)samples.push(a.stats);
   }
   signatures.push({team,category:s.name,keys:s.keys,labels:Array.isArray(s.labels)?s.labels:null,valid,invalid,samples});
  }
 }
 if(!signatures.some(s=>s.team===game.home&&s.valid>0)||!signatures.some(s=>s.team===game.away&&s.valid>0))return fail('NO_TWO_TEAM_PLAYER_EVIDENCE');
 return {status:'SOURCE_BOX_IDENTITY_VERIFIED',gameId:game.id,players:players.size,signatures,withheld,normalizedStatsVerified:false,projection_enabled:false};
}
module.exports={schedule,inspect};
