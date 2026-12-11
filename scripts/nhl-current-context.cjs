'use strict';
const id=x=>Number.isSafeInteger(x)&&x>0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const stamp=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const fail=reason=>({status:'UNAVAILABLE',reason,adjustment:null});
function parse(raw,team){
 if(!id(team)||!Array.isArray(raw?.games))throw Error('Invalid schedule');
 const seen=new Set(),games=[];
 for(const g of raw.games){
  if(g.gameType!==2)continue;
  const home=g.homeTeam?.id,away=g.awayTeam?.id,start=stamp(g.startTimeUTC);
  if(!id(g.id)||!id(home)||!id(away)||home===away||![home,away].includes(team)||!date(g.gameDate)||!Number.isFinite(start)||seen.has(g.id))throw Error('Schedule identity conflict');
  seen.add(g.id);games.push({gameId:g.id,date:g.gameDate,start,home,away,state:g.gameState,code:(home===team?g.awayTeam:g.homeTeam)?.abbrev});
 }
 return games.sort((a,b)=>a.start-b.start);
}
function fresh(fetchedAt,now){const t=stamp(fetchedAt);return Number.isFinite(now)&&Number.isFinite(t)&&t<=now&&now-t<=30*60000;}
function select(raw,{team,now,fetchedAt}={}){
 if(!fresh(fetchedAt,now))return fail('STALE_SCHEDULE');
 try{
 const games=parse(raw,team),g=games.find(g=>g.start>now&&g.start-now<=7*86400000&&g.state==='FUT');
 if(!g)return fail('NO_ELIGIBLE_UPCOMING_GAME');
 return {status:'SCHEDULED_GAME',...g,team,opponent:g.home===team?g.away:g.home,fetchedAt,adjustment:null};
 }catch{return fail('INVALID_SCHEDULE');}
}
function rest(games,g,now){
 const prior=games.filter(x=>x.start<g.start).at(-1);
 if(!prior||!['OFF','FINAL'].includes(prior.state)||prior.start>=now||prior.date>=g.date)return {status:'UNKNOWN'};
 const days=(Date.parse(g.date)-Date.parse(prior.date))/86400000;
 return {status:'OBSERVED_SCHEDULE_GAP',previousGameId:prior.gameId,previousDate:prior.date,calendarDaysBetween:days,backToBack:days===1,completenessVerified:false};
}
function combine(own,other,{team,now,fetchedAt,opponentFetchedAt}={}){
 const g=select(own,{team,now,fetchedAt});if(g.status!=='SCHEDULED_GAME')return g;
 if(!fresh(opponentFetchedAt,now))return fail('STALE_OPPONENT_SCHEDULE');
 try{
 const a=parse(own,team),b=parse(other,g.opponent),match=b.find(x=>x.gameId===g.gameId);
 if(!match||['date','start','home','away','state'].some(k=>match[k]!==g[k]))return fail('OPPONENT_GAME_CONFLICT');
 return {...g,status:'MATCHED_SCHEDULE_CONTEXT',teamRest:rest(a,g,now),opponentRest:rest(b,g,now),startingGoalie:'UNKNOWN',lineup:'UNKNOWN',playerAvailability:'UNKNOWN',limitations:['Schedule gaps use provider calendar dates, not verified rest hours.','Current player membership, starting goalies and lineups are not confirmed.'],adjustment:null};
 }catch{return fail('INVALID_OPPONENT_SCHEDULE');}
}
async function acquire({team,club,season,fetcher=fetch,clock=Date.now}={}){
 let requests=0;const unavailable=reason=>({...fail(reason),requests});
 if(!id(team)||typeof club!=='string'||!/^[A-Z]{3}$/.test(club)||typeof season!=='string'||!/^\d{8}$/.test(season)||Number(season.slice(4))!==Number(season.slice(0,4))+1)return unavailable('INVALID_INPUT');
 async function get(code){
 if(++requests>2)throw Error('Budget');
 const r=await fetcher('https://api-web.nhle.com/v1/club-schedule-season/'+code+'/'+season,{redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
 if(!r.ok)throw Error('HTTP');
 const reader=r.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Size');parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const bytes=new Uint8Array(size);let off=0;for(const p of parts){bytes.set(p,off);off+=p.length;}return JSON.parse(new TextDecoder().decode(bytes));
 }
 try{const fetchedAt=new Date(clock()).toISOString(),own=await get(club),g=select(own,{team,now:clock(),fetchedAt});
 if(g.status!=='SCHEDULED_GAME')return {...g,requests};
 if(typeof g.code!=='string'||!/^[A-Z]{3}$/.test(g.code))return unavailable('OPPONENT_CODE_UNAVAILABLE');
 const opponentFetchedAt=new Date(clock()).toISOString(),other=await get(g.code);
 return {...combine(own,other,{team,now:clock(),fetchedAt,opponentFetchedAt}),requests};
 }catch{return unavailable('SOURCE_UNAVAILABLE');}
}
module.exports={select,combine,acquire};
