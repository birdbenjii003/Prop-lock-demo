'use strict';
const aliases={GS:'GSW',NY:'NYK',NO:'NOP',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'};
const teams=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
const team=x=>aliases[x]||x;
const id=x=>typeof x==='string'&&/^\d+$/.test(x);
function nbaBoxscoreNormalize(raw,game,{now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason});
 if(!id(game?.id)||game.status!=='FINAL'||!teams.has(game.home)||!teams.has(game.away)||game.home===game.away||!Number.isFinite(Date.parse(game.start))||Date.parse(game.start)>=now)return fail('SCHEDULE_GAME_UNVERIFIED');
 const c=raw?.header?.competitions;
 if(raw?.header?.id!==game.id||!Array.isArray(c)||c.length!==1||c[0].id!==game.id||Date.parse(c[0].date)!==Date.parse(game.start)||c[0].status?.type?.name!=='STATUS_FINAL'||c[0].status.type.completed!==true)return fail('BOX_GAME_UNVERIFIED');
 const sides=c[0].competitors;
 if(!Array.isArray(sides)||sides.length!==2||sides.filter(x=>x.homeAway==='home'&&team(x.team?.abbreviation)===game.home).length!==1||sides.filter(x=>x.homeAway==='away'&&team(x.team?.abbreviation)===game.away).length!==1)return fail('BOX_TEAM_MISMATCH');
 // ESPN summary may omit status.period. Both final team linescores must
 // independently agree on the number of completed periods.
 const explicit=c[0].status.period;
 const counts=sides.map(x=>Array.isArray(x.linescores)&&x.linescores.length>=4&&x.linescores.length<=10&&x.linescores.every(y=>typeof y?.displayValue==='string'&&/^\d+$/.test(y.displayValue))?x.linescores.length:null);
 const inferred=counts[0]!==null&&counts[0]===counts[1]?counts[0]:null;
 const hasLines=sides.some(x=>x.linescores!==undefined);
 const periods=explicit===undefined?inferred:explicit;
 if(!Number.isInteger(periods)||periods<4||periods>10||(hasLines&&inferred!==periods))return {...fail('PERIODS_UNVERIFIED'),diagnostic:{explicit:explicit??null,counts,boxscoreMinutes:c[0].boxscoreMinutes??null}};

 const box=raw.boxscore;
 if(!Array.isArray(box?.teams)||box.teams.length!==2||!Array.isArray(box.players)||box.players.length!==2)return fail('BOX_SHAPE_INVALID');
 const integer=x=>typeof x==='string'&&/^\d+$/.test(x)&&Number(x)<=250?Number(x):null;
 const attempts=x=>{const m=typeof x==='string'&&x.match(/^(\d+)-(\d+)$/);return m&&Number(m[1])<=Number(m[2])&&Number(m[2])<=250?Number(m[2]):null;};
 const stats=t=>{
  const a=box.teams.filter(x=>team(x.team?.abbreviation)===t);
  if(a.length!==1||!Array.isArray(a[0].statistics))return null;
  const get=n=>{const v=a[0].statistics.filter(x=>x.name===n);return v.length===1?v[0].displayValue:null;};
  const s={fga:attempts(get('fieldGoalsMade-fieldGoalsAttempted')),fta:attempts(get('freeThrowsMade-freeThrowsAttempted')),orb:integer(get('offensiveRebounds')),tov:integer(get('totalTurnovers'))};
  return Object.values(s).every(Number.isInteger)&&s.fga>0&&s.orb<=s.fga?s:null;
 };
 const homeStats=stats(game.home),awayStats=stats(game.away);
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(game.start));
 const participation={},history=[];
 const allIds=new Set();
 for(const t of [game.home,game.away]){
  const a=box.players.filter(x=>team(x.team?.abbreviation)===t);
  if(a.length!==1||!Array.isArray(a[0].statistics)||a[0].statistics.length!==1)return fail('PLAYER_BOX_SHAPE_INVALID');
  const s=a[0].statistics[0],keys=s.keys;
  if(!Array.isArray(keys)||new Set(keys).size!==keys.length||!Array.isArray(s.athletes))return fail('PLAYER_STAT_SCHEMA_INVALID');
  const players=[];
  for(const p of s.athletes){
   const pid=p.athlete?.id;
   if(!id(pid)||allIds.has(pid))return fail('PLAYER_ID_INVALID');
   allIds.add(pid);
   if(p.didNotPlay===true){players.push({id:pid,participation:'DNP',minutes:0});continue;}
   const get=k=>keys.includes(k)&&Array.isArray(p.stats)?p.stats[keys.indexOf(k)]:null;
   const m=get('minutes'),match=typeof m==='string'&&m.match(/^(\d+):(\d{2})$/);
   const minutes=match&&Number(match[2])<60?Number(match[1])+Number(match[2])/60:integer(m);
   const fga=attempts(get('fieldGoalsMade-fieldGoalsAttempted')),fta=attempts(get('freeThrowsMade-freeThrowsAttempted')),tov=integer(get('turnovers'));
   if(p.didNotPlay!==false||!Number.isFinite(minutes)||minutes<=0||minutes>48+5*(periods-4)||![fga,fta,tov].every(v=>Number.isInteger(v)&&v<=100)){players.push({id:pid,participation:'UNKNOWN',minutes:null});continue;}
   players.push({id:pid,participation:'PLAYED',minutes,fga,fta,tov});
   const made=get('threePointFieldGoalsMade-threePointFieldGoalsAttempted');
   const threes=attempts(made)===null?null:Number(made.split('-')[0]);
   const values={points:integer(get('points')),rebounds:integer(get('rebounds')),assists:integer(get('assists')),threes,steals:integer(get('steals')),blocks:integer(get('blocks')),turnovers:tov};
   const name=p.athlete?.displayName;
   if(typeof name==='string'&&name.trim()&&Object.values(values).every(Number.isInteger)&&threes*3<=values.points)history.push({playerId:pid,gameId:game.id,name,team:t,opponent:t===game.home?game.away:game.home,date,completed:true,minutes,...values});
  }
  participation[t]={gameId:game.id,date,team:t,status:'FINAL',players};
 }
 return {status:'NORMALIZED_BOX_SCORE',gameId:game.id,diagnostic:{periods,periodSource:explicit===undefined?'MATCHED_FINAL_LINESCORES':'STATUS_PERIOD',teamStatNames:box.teams.map(t=>t.statistics?.map(v=>v.name)),playerKeys:box.players.map(t=>t.statistics?.map(v=>v.keys)),participationCounts:Object.fromEntries(Object.entries(participation).map(([t,g])=>[t,g.players.reduce((a,p)=>(a[p.participation]=(a[p.participation]||0)+1,a),{})]))},pace:homeStats&&awayStats?{gameId:game.id,start:game.start,home:game.home,away:game.away,periods,homeStats,awayStats}:null,participation,history,projection_enabled:false};
}
module.exports={nbaBoxscoreNormalize};
