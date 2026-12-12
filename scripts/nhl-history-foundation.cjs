'use strict';
const id=x=>Number.isSafeInteger(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const fields={SKATER:['goals','assists','points','shots','hits','blockedShots','penaltyMinutes','powerPlayGoals'],GOALIE:['saves','shotsAgainst','goalsAgainst']};
function toi(x){if(typeof x!=='string'||!/^\d{1,3}:[0-5]\d$/.test(x))return null;const [m,s]=x.split(':').map(Number);return m*60+s;}
function schedule(raw){
 if(!Array.isArray(raw?.games))throw Error('Missing club games');
 const seen=new Set(),games=[];
 for(const g of raw.games){
  if(g.gameType!==2||!['OFF','FINAL'].includes(g.gameState))continue;
  const home=g.homeTeam?.id,away=g.awayTeam?.id;
  if(!id(g.id)||!id(home)||!id(away)||home===away||!date(g.gameDate)||seen.has(g.id))throw Error('Invalid completed game identity');
  seen.add(g.id);games.push({gameId:g.id,date:g.gameDate,home,away});
 }
 return games.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId-b.gameId);
}
// Documented own-goal discrepancy: STL at TOR, 2025-11-18.
// NHL recap: https://www.nhl.com/blues/news/st-louis-blues-toronto-maple-leafs-game-recap-november-18-2025-x8926
// Reuters: https://www.reuters.com/sports/nhl/william-nylander-scores-late-ot-scuffling-leafs-edge-blues--flm-2025-11-19/
function goalieCountsValid(r){
 const s=r.stats;
 if(!s||!['saves','shotsAgainst','goalsAgainst'].every(k=>count(s[k])))return false;
 return s.saves+s.goalsAgainst===s.shotsAgainst;
}
function documentedGoalieConflict(r){
 return r.gameId==='2025020307'&&r.date==='2025-11-18'&&r.playerId===8479361&&r.team==='10'&&r.opp==='19'&&r.seconds===3846&&r.goalieRole==='STARTER'&&r.stats?.saves===28&&r.stats?.shotsAgainst===29&&r.stats?.goalsAgainst===2;
}
// Exact source discrepancy captured in expanded history audit #9; cause unconfirmed.
function expandedGoalieConflict(r){
 return r.gameId==='2025020184'&&r.playerId===8482137&&r.team==='28'&&r.seconds===3708&&r.goalieRole==='STARTER'&&r.stats?.saves===37&&r.stats?.shotsAgainst===38&&r.stats?.goalsAgainst===2;
}
const conflictReasons=['DOCUMENTED_OWN_GOAL_SOURCE_CONFLICT','DOCUMENTED_EXPANDED_GOALIE_SOURCE_CONFLICT'];
// Collection-only quarantine: arithmetic discrepancy, not a verified own-goal cause.
const pendingReason='PENDING_GOALIE_ARITHMETIC_REVIEW';
const pendingSkaterReason='PENDING_PAIRED_SCORING_REVIEW';
const pendingReasons=[pendingReason,pendingSkaterReason];
function arithmeticConflict(r){
 const s=r.stats;
 return r.goalieRole==='STARTER'&&r.seconds>=3300&&r.seconds<=3900&&s&&['saves','shotsAgainst','goalsAgainst'].every(k=>count(s[k]))&&s.shotsAgainst>0&&s.saves<=s.shotsAgainst&&s.goalsAgainst<=s.shotsAgainst&&s.saves+s.goalsAgainst===s.shotsAgainst+1;
}
function normalize(raw,g,{quarantine=false}={}){
 if(!id(g?.gameId)||!id(g.home)||!id(g.away)||g.home===g.away||!date(g.date)||raw?.id!==g.gameId||raw.gameDate!==g.date||raw.gameType!==2||!['OFF','FINAL'].includes(raw.gameState)||raw.homeTeam?.id!==g.home||raw.awayTeam?.id!==g.away)throw Error('Box score identity or completion mismatch');
 const rows=[],withheld=[],seen=new Set();
 for(const side of ['home','away']){
  const t=raw.playerByGameStats?.[side+'Team'],team=g[side],opp=g[side==='home'?'away':'home'];
  if(!t||!['forwards','defense','goalies'].every(k=>Array.isArray(t[k])))throw Error('Missing player groups');
  for(const group of ['forwards','defense','goalies'])for(const p of t[group]){
   const role=group==='goalies'?'GOALIE':'SKATER',playerId=p.playerId,name=p.name?.default;
   if(!id(playerId)||typeof name!=='string'||!name.trim()||seen.has(playerId))throw Error('Player identity conflict');
   seen.add(playerId);const seconds=toi(p.toi);
   const withhold=(reason,sourceEvidence)=>withheld.push({gameId:g.gameId,playerId,team,role,reason,...(sourceEvidence?{sourceEvidence}:{})});
   if(seconds===null||seconds<=0||seconds>3900){withhold(seconds===0?'NO_ICE_TIME':'INVALID_ICE_TIME',seconds===0?null:{toi:p.toi??null});continue;}
   let stats;
   if(role==='SKATER'){
    stats={goals:p.goals,assists:p.assists,points:p.points,shots:p.sog,hits:p.hits,blockedShots:p.blockedShots,penaltyMinutes:p.pim,powerPlayGoals:p.powerPlayGoals};
    if(!Object.values(stats).every(count)||stats.points!==stats.goals+stats.assists||stats.goals>stats.shots||stats.powerPlayGoals>stats.goals){withhold('INVALID_SKATER_STATS',{stats:Object.fromEntries(Object.entries(stats).map(([k,v])=>[k,v??null])),toi:p.toi});continue;}
   }else{
    const m=typeof p.saveShotsAgainst==='string'?p.saveShotsAgainst.match(/^(\d+)\/(\d+)$/):null;
    stats={saves:m?Number(m[1]):null,shotsAgainst:m?Number(m[2]):null,goalsAgainst:p.goalsAgainst};
    if(!goalieCountsValid({stats})){const evidence={gameId:String(g.gameId),date:g.date,playerId,team:String(team),opp:String(opp),seconds,goalieRole:p.starter===true?'STARTER':null,stats};withhold(documentedGoalieConflict(evidence)?conflictReasons[0]:expandedGoalieConflict(evidence)?conflictReasons[1]:quarantine&&arithmeticConflict(evidence)?pendingReason:'INVALID_GOALIE_STATS');if([pendingReason,'INVALID_GOALIE_STATS'].includes(withheld.at(-1).reason))withheld.at(-1).sourceEvidence={...evidence,rawSaveShotsAgainst:p.saveShotsAgainst??null};continue;}
   }
   const pp=role==='SKATER'?toi(p.powerPlayToi):null;
   rows.push({powerPlaySeconds:pp!==null&&pp<=seconds?pp:null,sport:'NHL',playerKey:'nhl:'+playerId,playerId,name,role,position:role==='SKATER'?(group==='defense'?'D':(['C','L','R'].includes(p.position)?p.position:null)):'G',goalieRole:role==='GOALIE'?(p.starter===true?'STARTER':p.starter===false?'RELIEVER':null):null,gameId:String(g.gameId),date:g.date,team:String(team),opp:String(opp),venueSide:side,seconds,stats});
  }
 }
 if(quarantine){
  // Only isolate a single excess credited goal paired with a single opposing goalie discrepancy.
  for(const team of [g.home,g.away]){
   const opp=team===g.home?g.away:g.home;
   const skaters=withheld.filter(r=>r.team===team&&r.reason==='INVALID_SKATER_STATS');
   const goalies=withheld.filter(r=>r.team===opp&&r.role==='GOALIE'&&[pendingReason,...conflictReasons].includes(r.reason));
   if(skaters.length!==1||goalies.length!==1)continue;
   const r=skaters[0],s=r.sourceEvidence?.stats;
   if(s&&fields.SKATER.every(k=>count(s[k]))&&s.goals===s.shots+1&&s.points===s.goals+s.assists&&s.powerPlayGoals<=s.goals){
    r.reason=pendingSkaterReason;r.sourceEvidence.pairedGoalieId=goalies[0].playerId;r.sourceEvidence.pairedGoalieReason=goalies[0].reason;
   }
  }
 }
 return {rows,withheld};
}
async function collect(games,{load,limit=12,cache=new Map(),quarantine=false}={}){
 if(!Array.isArray(games)||typeof load!=='function'||!Number.isInteger(limit)||limit<0||limit>24||new Set(games.map(g=>g.gameId)).size!==games.length)throw Error('Invalid collection inputs');
 const rows=[],withheld=[],completed=[],partial=[],failures=[];let requests=0,reused=0;
 for(const g of games){
  let raw=cache.get(g.gameId);try{
   if(raw){try{normalize(raw,g,{quarantine});reused++;}catch{cache.delete(g.gameId);raw=null;}}
   if(!raw){if(requests>=limit)continue;requests++;raw=await load(g);}
   const x=normalize(raw,g,{quarantine});
   const permitted=quarantine?[...conflictReasons,...pendingReasons]:conflictReasons;
   if(quarantine&&x.withheld.some(r=>!['NO_ICE_TIME',...permitted].includes(r.reason))){
    const rejected=x.withheld.filter(r=>!['NO_ICE_TIME',...permitted].includes(r.reason));
    console.log('NHL_UNEXPECTED_WITHHELD_DIAGNOSTIC',JSON.stringify({gameId:g.gameId,rejected}));
    withheld.push(...x.withheld);
    throw Error('Unexpected withheld evidence');
   }
   const documentedPartial=x.withheld.some(r=>permitted.includes(r.reason));
   for(const team of [g.home,g.away])for(const role of ['SKATER','GOALIE'])if(!x.rows.some(r=>r.team===String(team)&&r.role===role)){if(documentedPartial&&role==='GOALIE'&&x.withheld.some(r=>r.team===team&&permitted.includes(r.reason))&&x.withheld.filter(r=>r.team===team&&r.role===role).every(r=>['NO_ICE_TIME',...permitted].includes(r.reason)))continue;const group=raw.playerByGameStats?.[(team===g.home?'home':'away')+'Team'];const details={team,role,withheld:x.withheld.filter(r=>r.team===team&&r.role===role),goalies:role==='GOALIE'?group?.goalies?.map(p=>({playerId:p.playerId,toi:p.toi,starter:p.starter,saveShotsAgainst:p.saveShotsAgainst,goalsAgainst:p.goalsAgainst})):undefined};console.log('NHL_ROLE_EVIDENCE_DIAGNOSTIC',JSON.stringify({gameId:g.gameId,...details}));throw Error('Incomplete team role evidence');}
   rows.push(...x.rows);withheld.push(...x.withheld);if(documentedPartial)partial.push(g.gameId);else completed.push(g.gameId);cache.set(g.gameId,raw);
  }catch(e){failures.push({gameId:g.gameId,reason:String(e.message||e).slice(0,200)});}
 }
 const depth=new Map();for(const r of rows)depth.set(r.playerKey,(depth.get(r.playerKey)||0)+1);
 return {rows,withheld,completed,partial,failures,requests,reused,missing:games.filter(g=>!completed.includes(g.gameId)).map(g=>g.gameId),teamsCovered:new Set(rows.map(r=>r.team)).size,playerDepth:Object.fromEntries([5,10,20].map(n=>[n,[...depth.values()].filter(v=>v>=n).length])),seasonCompletenessVerified:false};
}
module.exports={fields,toi,schedule,normalize,collect,documentedGoalieConflict,expandedGoalieConflict,conflictReasons,pendingReason,pendingSkaterReason,pendingReasons,arithmeticConflict};
