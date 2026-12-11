'use strict';
const id=x=>Number.isSafeInteger(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
function outs(ip){if(typeof ip!=='string'||!/^\d+\.[012]$/.test(ip))return null;const [a,b]=ip.split('.').map(Number);return a*3+b;}
function schedule(raw){
 const games=[],seen=new Set();
 if(!Array.isArray(raw?.dates))throw Error('Missing schedule dates');
 for(const d of raw.dates){if(!Array.isArray(d.games))throw Error('Missing games');for(const g of d.games){
 if(g.gameType!=='R'||g.status?.abstractGameState!=='Final'||g.status?.codedGameState!=='F')continue;
 const home=g.teams?.home?.team?.id,away=g.teams?.away?.team?.id;
 if(!id(g.gamePk)||!id(home)||!id(away)||home===away||seen.has(g.gamePk)||!/^\d{4}-\d{2}-\d{2}$/.test(g.officialDate)||!Number.isFinite(Date.parse(g.officialDate))||new Date(g.officialDate).toISOString().slice(0,10)!==g.officialDate)throw Error('Invalid final game identity');
 seen.add(g.gamePk);games.push({gameId:g.gamePk,date:g.officialDate,home,away});
 }}
 return games.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId-b.gameId);
}
function normalize(raw,g){
 const rows=[],seen=new Set(),withheld=[];
 if(!id(g?.gameId)||!id(g.home)||!id(g.away)||g.home===g.away)throw Error('Invalid game');
 for(const side of ['home','away']){
 const t=raw?.teams?.[side],team=g[side],opponent=g[side==='home'?'away':'home'];
 if(t?.team?.id!==team||!t.players||!Array.isArray(t.batters)||!Array.isArray(t.pitchers))throw Error('Box score team or participation mismatch');
 for(const [role,list] of [['BATTER',t.batters],['PITCHER',t.pitchers]])for(const playerId of list){
 const p=t.players['ID'+playerId],key=playerId+':'+role;
 if(!id(playerId)||p?.person?.id!==playerId||typeof p.person.fullName!=='string'||!p.person.fullName.trim()||seen.has(key))throw Error('Player identity conflict');
 seen.add(key);
 const s=p.stats?.[role==='BATTER'?'batting':'pitching'];
 if(!s){withheld.push({playerId,role,reason:'STATS_MISSING'});continue;}
 if(typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length===0){withheld.push({playerId,role,reason:'EMPTY_STAT_EVIDENCE',emptyStats:true,opportunityState:'UNKNOWN'});continue;}
 const stats=role==='BATTER'?{plateAppearances:s.plateAppearances,atBats:s.atBats,hits:s.hits,totalBases:s.totalBases,homeRuns:s.homeRuns,runs:s.runs,rbi:s.rbi,walks:s.baseOnBalls,strikeouts:s.strikeOuts,stolenBases:s.stolenBases}:{outs:outs(s.inningsPitched),battersFaced:s.battersFaced,strikeouts:s.strikeOuts,hitsAllowed:s.hits,walksAllowed:s.baseOnBalls,earnedRuns:s.earnedRuns};
 const issues=Object.entries(stats).filter(([,v])=>!count(v)).map(([field,v])=>({field,kind:field==='outs'?'INVALID_INNINGS':v===undefined?'MISSING':v===null?'NULL':typeof v!=='number'?'WRONG_TYPE':'INVALID_COUNT'}));
 if(role==='BATTER'){
  for(const [a,b] of [['hits','atBats'],['atBats','plateAppearances'],['homeRuns','hits'],['hits','totalBases']])if(count(stats[a])&&count(stats[b])&&stats[a]>stats[b])issues.push({field:a+':'+b,kind:'RELATION_CONFLICT'});
  if(count(stats.totalBases)&&count(stats.hits)&&stats.totalBases>4*stats.hits)issues.push({field:'totalBases:hits',kind:'RELATION_CONFLICT'});
 }else if(count(stats.strikeouts)&&count(stats.battersFaced)&&stats.strikeouts>stats.battersFaced)issues.push({field:'strikeouts:battersFaced',kind:'RELATION_CONFLICT'});
 if(issues.length){withheld.push({playerId,role,reason:'STAT_FIELDS_INVALID',issues,sourceKeys:Object.keys(s).sort(),opportunityState:role==='BATTER'?(count(s.plateAppearances)?s.plateAppearances===0?'ZERO':'POSITIVE':'UNKNOWN'):(count(s.battersFaced)?s.battersFaced===0?'ZERO':'POSITIVE':'UNKNOWN'),emptyStats:Object.keys(s).length===0});continue;}
 // A listed batter with zero plate appearances is not a zero-hit opportunity.
 if(role==='BATTER'&&stats.plateAppearances===0){withheld.push({playerId,role,reason:'NO_PLATE_APPEARANCES'});continue;}
 if(role==='PITCHER'&&stats.battersFaced===0){withheld.push({playerId,role,reason:'NO_BATTERS_FACED'});continue;}
 const pitchingRole=role==='PITCHER'?(s.gamesStarted===1?'STARTER':s.gamesStarted===0?'RELIEVER':null):null;
 const throwsHand=['L','R'].includes(p.person.pitchHand?.code)?p.person.pitchHand.code:null;
 rows.push({pitchingRole,throwsHand,venueSide:side,sport:'MLB',playerKey:'mlb:'+playerId,playerId,name:p.person.fullName,role,gameId:String(g.gameId),date:g.date,team:String(team),opp:String(opponent),stats});
 }}
 return {rows,withheld};
}
module.exports={schedule,normalize,outs};
