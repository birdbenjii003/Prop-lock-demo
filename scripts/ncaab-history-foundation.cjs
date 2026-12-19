'use strict';
// Reuse the existing basketball stat readers; never use NBA team aliases in college data.
const {NBA_STATS}=require('./nba-history-foundation');
const {finalMargin}=require('./ncaab-game-script.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const int=x=>typeof x==='string'&&/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))&&Number(x)<=250?Number(x):null;
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const day=s=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(s));
const final=x=>x?.type?.name==='STATUS_FINAL'&&x.type.completed===true;
const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false});
function sides(c){
 if(!Array.isArray(c)||c.length!==2)return null;
 const h=c.filter(x=>x.homeAway==='home'),a=c.filter(x=>x.homeAway==='away');
 if(h.length!==1||a.length!==1||!id(h[0].team?.id)||!id(a[0].team?.id)||h[0].team.id===a[0].team.id)return null;
 return {home:h[0].team.id,away:a[0].team.id};
}
function schedule(raw,{date,now=Date.now()}={}){
 if(!validDate(date)||!Array.isArray(raw?.events))return fail('INVALID_SCOREBOARD');
 const games=[],withheld=[],seen=new Set();
 for(const e of raw.events){
  if(!id(e?.id)||seen.has(e.id))return fail('EVENT_IDENTITY_CONFLICT');
  seen.add(e.id);
  if(!final(e.status))continue;
  const c=Array.isArray(e.competitions)&&e.competitions.length===1?e.competitions[0]:null;
  const side=sides(c?.competitors),start=Date.parse(e.date);
  if(!side||c.id!==e.id||!final(c.status)||!Number.isFinite(start)||Date.parse(c.date)!==start||start>=now||day(start)!==date){withheld.push({gameId:e.id,reason:'FINAL_EVENT_UNVERIFIED'});continue;}
  games.push({id:e.id,start:new Date(start).toISOString(),date,...side,status:'FINAL',neutralSite:typeof c.neutralSite==='boolean'?c.neutralSite:null});
 }
 return {status:'DESCRIPTIVE_SCHEDULE',date,games,withheld,events:raw.events.length,completeCoverageVerified:false,projection_enabled:false};
}
function normalize(raw,game,{now=Date.now()}={}){
 if(!id(game?.id)||!id(game.home)||!id(game.away)||game.home===game.away||game.status!=='FINAL'||!validDate(game.date)||!Number.isFinite(Date.parse(game.start))||Date.parse(game.start)>=now||day(game.start)!==game.date)return fail('SCHEDULE_GAME_UNVERIFIED');
 const c=raw?.header?.competitions;
 if(raw?.header?.id!==game.id||!Array.isArray(c)||c.length!==1||c[0].id!==game.id||Date.parse(c[0].date)!==Date.parse(game.start)||!final(c[0].status))return fail('BOX_GAME_UNVERIFIED');
 const side=sides(c[0].competitors);
 if(!side||side.home!==game.home||side.away!==game.away)return fail('BOX_TEAM_MISMATCH');
 const ss=c[0].competitors,counts=ss.map(x=>Array.isArray(x.linescores)&&x.linescores.length>=2&&x.linescores.length<=12&&x.linescores.every(y=>int(y.displayValue)!==null)?x.linescores.length:null);
 const explicit=c[0].status.period,inferred=counts[0]!==null&&counts[0]===counts[1]?counts[0]:null;
 const periods=explicit===undefined?inferred:explicit;
 if(!Number.isInteger(periods)||periods<2||periods>12||(ss.some(x=>x.linescores!==undefined)&&periods!==inferred))return {...fail('PERIODS_UNVERIFIED'),diagnostic:{explicit:explicit??null,counts}};
 const maxMinutes=40+5*(periods-2),box=raw?.boxscore;
 if(!Array.isArray(box?.players)||box.players.length!==2)return fail('PLAYER_BOX_SHAPE_INVALID');
 const rows=[],withheld=[],seen=new Set(),coverage={};
 const shooting=x=>{const m=typeof x==='string'&&x.match(/^(\d+)-(\d+)$/);if(!m)return null;const made=int(m[1]),attempts=int(m[2]);return made!==null&&attempts!==null&&made<=attempts?{made,attempts}:null;};
 for(const team of [game.home,game.away]){
  const groups=box.players.filter(x=>x.team?.id===team);
  if(groups.length!==1||!Array.isArray(groups[0].statistics)||!groups[0].statistics.length)return fail('PLAYER_TEAM_MISMATCH');
  coverage[team]={played:0,dnp:0,withheld:0};
  for(const s of groups[0].statistics){
   if(!Array.isArray(s.keys)||new Set(s.keys).size!==s.keys.length||!Array.isArray(s.athletes))return fail('PLAYER_STAT_SCHEMA_INVALID');
   for(const p of s.athletes){
    const pid=p.athlete?.id;
    if(!id(pid)||seen.has(pid))return fail('PLAYER_IDENTITY_CONFLICT');
    seen.add(pid);
    if(p.didNotPlay===true){coverage[team].dnp++;continue;}
    const get=k=>s.keys.includes(k)&&Array.isArray(p.stats)?p.stats[s.keys.indexOf(k)]:null;
    const m=get('minutes'),mt=typeof m==='string'&&m.match(/^(\d+):(\d{2})$/);
    const minutes=mt&&Number(mt[2])<60?Number(mt[1])+Number(mt[2])/60:int(m);
    const fg=shooting(get('fieldGoalsMade-fieldGoalsAttempted')),three=shooting(get('threePointFieldGoalsMade-threePointFieldGoalsAttempted')),ft=shooting(get('freeThrowsMade-freeThrowsAttempted'));
    const stats={points:int(get('points')),rebounds:int(get('rebounds')),assists:int(get('assists')),threes:three?.made??null,steals:int(get('steals')),blocks:int(get('blocks')),turnovers:int(get('turnovers'))};
    let reason=null;
    if(!Number.isFinite(minutes)||minutes<=0||minutes>maxMinutes)reason='MINUTES_UNVERIFIED';
    else if(typeof p.athlete?.displayName!=='string'||!p.athlete.displayName.trim()||!Object.values(stats).every(Number.isInteger)||!fg||!three||!ft||three.made>fg.made||three.attempts>fg.attempts||stats.points!==2*fg.made+three.made+ft.made)reason='STATS_UNVERIFIED';
    if(reason){coverage[team].withheld++;withheld.push({playerId:pid,team,reason});continue;}
    coverage[team].played++;
    const row={sport:'NCAAB',provider:'ESPN',playerId:pid,playerKey:'ncaab:espn:'+pid,name:p.athlete.displayName,gameId:game.id,date:game.date,start:new Date(game.start).toISOString(),neutralSite:typeof game.neutralSite==='boolean'&&game.neutralSite===c[0].neutralSite?game.neutralSite:null,team,opponent:team===game.home?game.away:game.home,venueSide:team===game.home?'home':'away',completed:true,gamePeriods:periods,finalMargin:finalMargin(ss,team,periods),minutes,...stats,shooting:{fgMade:fg.made,fgAttempts:fg.attempts,threeMade:three.made,threeAttempts:three.attempts,ftMade:ft.made,ftAttempts:ft.attempts}};
    if(!validShooting(row))delete row.shooting; // Preserve core stats; withhold anomalous optional shot evidence.
    rows.push(row);
   }
  }
 }
 const status=[game.home,game.away].every(t=>coverage[t].played>=5)?'NORMALIZED_BOX_SCORE':'INSUFFICIENT_TEAM_COVERAGE';
 return {status,gameId:game.id,periods,maxMinutes,coverage,withheld,rows:status==='NORMALIZED_BOX_SCORE'?rows:[],projection_enabled:false,completeCoverageVerified:false};
}
function validShooting(r){
 if(r.shooting===undefined)return true;
 const v=r.shooting;if(!v||!['fgMade','fgAttempts','threeMade','threeAttempts','ftMade','ftAttempts'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0&&v[k]<=250))return false;
 return v.fgMade<=v.fgAttempts&&v.threeMade<=v.threeAttempts&&v.ftMade<=v.ftAttempts&&v.threeMade<=v.fgMade&&v.threeAttempts<=v.fgAttempts&&v.fgMade-v.threeMade<=v.fgAttempts-v.threeAttempts&&v.threeMade===r.threes&&2*v.fgMade+v.threeMade+v.ftMade===r.points;
}
function profiles(rows){
 const groups=new Map(),seen=new Set();
 for(const r of rows){
  if(r.sport!=='NCAAB'||r.provider!=='ESPN'||!id(r.playerId)||r.playerKey!=='ncaab:espn:'+r.playerId||!id(r.gameId)||!id(r.team)||!id(r.opponent)||r.team===r.opponent||!validDate(r.date)||r.completed!==true||!Number.isFinite(r.minutes)||r.minutes<=0||!['points','rebounds','assists','threes','steals','blocks','turnovers'].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||r.threes*3>r.points||!validShooting(r))return fail('HISTORY_INVALID');
  const k=r.playerKey+':'+r.gameId;if(seen.has(k))return fail('DUPLICATE_APPEARANCE');seen.add(k);
  const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);
 }
 const result=[];
 for(const [playerKey,a] of groups){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
  for(const [stat,read] of Object.entries(NBA_STATS))result.push({sport:'NCAAB',source:'historical',playerKey,name:a.at(-1).name,team:a.at(-1).team,stat,records:a.map(r=>({gameId:r.gameId,date:r.date,team:r.team,opp:r.opponent,minutes:r.minutes,value:read(r)}))});
 }
 return {status:result.length?'NORMALIZED_HISTORY':'NO_ELIGIBLE_HISTORY',profiles:result,appearances:seen.size,projection_enabled:false};
}
module.exports={schedule,normalize,profiles,validShooting};
