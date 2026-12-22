'use strict';
// Development diagnostic only: independently reported *fields* in the same
// source, not independent providers. No missing player stats are populated.
const fs=require('node:fs'),path=require('node:path');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {DATES}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const count=v=>Number.isSafeInteger(v)&&v>=0;
const action=(r,keys)=>r.completed===true&&keys.some(k=>Number.isFinite(r.stats[k])&&r.stats[k]>0);
const defensive=['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive Interceptions'];
const handling=['Passing Attempts','Carries','Receptions','Kick Returns','Punt Returns','Fumbles'];
const own=(r,k)=>Object.hasOwn(r.stats,k);
function reconcileNonnegative(rows,stat,total){
 if(!count(total))return {status:'TEAM_TOTAL_MISSING',sum:null};
 const reported=rows.filter(r=>own(r,stat));
 if(reported.some(r=>!count(r.stats[stat])))return {status:'INVALID_PLAYER_TOTAL',sum:null};
 const sum=reported.reduce((n,r)=>n+r.stats[stat],0);
 return {status:sum===total?'RECONCILED':sum>total?'PLAYER_SUM_EXCEEDS_TEAM':'UNEXPLAINED_TEAM_TOTAL',sum};
}
function gameDiagnostic(game,rows,teamSource){
 const out=[];
 if(!teamSource||teamSource.gameId!==game.id||teamSource.date!==game.date||teamSource.home!==game.home||teamSource.away!==game.away)return out;
 const seen=new Set();
 for(const r of rows){if(r.gameId!==game.id||r.date!==game.date||![game.home,game.away].includes(r.team)||r.opponent!==(r.team===game.home?game.away:game.home)||r.completed!==true||seen.has(r.playerKey))throw Error('TURNOVER_IDENTITY_CONFLICT');seen.add(r.playerKey);}
 for(const [team,opp] of [[game.home,game.away],[game.away,game.home]]){
  const ours=rows.filter(r=>r.team===team),theirs=rows.filter(r=>r.team===opp);
  const us=teamSource.teams[team]??{},them=teamSource.teams[opp]??{};
  const ownLost=us['Team fumbles lost'],ownThrown=us['Team interceptions thrown'],ownTurnovers=us['Team turnovers'];
  const reciprocal=them['Team interceptions thrown'],opposingPassers=reconcileNonnegative(theirs,'Interceptions',reciprocal);
  const intEvidence=reconcileNonnegative(ours,'Defensive Interceptions',reciprocal);
  const lostEvidence=reconcileNonnegative(ours,'Fumbles Lost',ownLost);
  const totalConsistent=count(ownLost)&&count(ownThrown)&&count(ownTurnovers)&&ownLost+ownThrown===ownTurnovers;
  const intEligible=intEvidence.status==='RECONCILED'&&opposingPassers.status==='RECONCILED';
  const lostEligible=lostEvidence.status==='RECONCILED'&&totalConsistent;
  for(const [stat,ok,check,role,alsoZero] of [
   ['Defensive Interceptions',intEligible,intEvidence,defensive,false],
   ['Interception Yards',intEligible,intEvidence,defensive,true],
   ['Interception TDs',intEligible,intEvidence,defensive,true],
   ['Fumbles Lost',lostEligible,lostEvidence,handling,false]
  ]){
   // A missing statistic is only a *candidate* for subsequent independent
   // verification, even with a reconciled nonnegative count. The source
   // does not establish complete player participation or scoring semantics.
   const candidates=ok?ours.filter(r=>!own(r,stat)&&action(r,role)&&(!alsoZero||!own(r,'Defensive Interceptions')||r.stats['Defensive Interceptions']===0)):[];
   out.push({stat,team,gameId:game.id,status:ok?'RECONCILED_CANDIDATE_ONLY':check.status==='RECONCILED'?'CROSS_FIELD_CONFLICT':check.status,candidates:candidates.map(r=>({playerKey:r.playerKey,team:r.team,date:r.date}))});
  }
 }
 return out;
}
function audit(dir,archive){
 const grouped=new Map();for(const r of archive.rows){const a=grouped.get(r.gameId)??[];a.push(r);grouped.set(r.gameId,a);}
 const totals=new Map();let sourceGames=0;
 for(const g of archive.games){
  const raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),s=sourceTeamStats(raw,g);
  if(!s)continue;sourceGames++;
  for(const x of gameDiagnostic(g,grouped.get(g.id)??[],s)){
   const a=totals.get(x.stat)??{stat:x.stat,teamGames:0,states:{},candidateRows:0,candidateGames:new Set(),histories:new Map()};
   a.teamGames++;a.states[x.status]=(a.states[x.status]??0)+1;a.candidateRows+=x.candidates.length;
   if(x.candidates.length)a.candidateGames.add(x.gameId);
   for(const c of x.candidates){const k=JSON.stringify([c.playerKey,c.team]),d=a.histories.get(k)??new Set();d.add(c.date);a.histories.set(k,d);}
   totals.set(x.stat,a);
  }
 }
 return {games:archive.games.length,sourceGames,results:[...totals.values()].map(({candidateGames,histories,...x})=>({...x,candidateGames:candidateGames.size,candidatePlayerTeamSix:[...histories.values()].filter(d=>d.size>=6).length})),unsupported:['Fumbles','Fumbles Recovered'],sourceIndependent:false,completeParticipationVerified:false,verifiedOutcomesAdded:0,missingValuesInferred:false,projection_enabled:false,calibrationVerified:false,oddsRequests:0,sourceRequests:0};
}
if(require.main===module){try{
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const p=loadNormalized({dir:'.ncaaf-history-2024',dates:DATES}),c=loadNormalized({dates:ALL});
 validateSeason(p,2024);validateSeason(c,2025);assertFiles('.ncaaf-history-2024',p);assertFiles('.ncaaf-source-cache',c);
 if(p.games.length!==632||c.games.length!==689)throw Error('LATEST_ARCHIVE_REQUIRED');
 console.log('NCAAF_TURNOVER_RECONCILIATION',JSON.stringify({prior:audit('.ncaaf-history-2024',p),current:audit('.ncaaf-source-cache',c)}));
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={reconcileNonnegative,gameDiagnostic,audit};
