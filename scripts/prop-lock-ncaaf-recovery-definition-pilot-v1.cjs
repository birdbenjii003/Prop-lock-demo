'use strict';
// Six-game source-definition diagnosis only. Does not alter outcomes, canonical scope or model.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const fixed=require('./prop-lock-ncaaf-recovery-source-quality-pilot-v1.json'),witnesses=require('./prop-lock-ncaaf-recovery-definition-pilot-v1.json');
const f='Fumbles Recovered',count=x=>Number.isSafeInteger(x)&&x>=0,norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const accepted=new Set(['NAMED','REVIEW_CONFIRMED']),pending=new Set(['IDENTITY_CONFLICT','PENALTY_PENDING']),k=r=>r.team+'|'+r.playerKey;
function equalMaps(a,b){return a.size===b.size&&[...a].every(([k,v])=>b.get(k)===v);}
function examine(p,s,rows){
 const ids=new Set(p.teams.map(t=>t.id));if(ids.size!==2||!Array.isArray(s.events)||new Set(s.events.map(e=>e.line)).size!==s.events.length||s.source!==p.source)throw Error('EVENT_MANIFEST_SCOPE');
 const namedAll=new Map(),namedOpp=new Map(),observed=new Map(),eventDetails=[],teamCounts=Object.fromEntries(p.teams.map(t=>[t.id,{sourceFumbles:t.fumbles,sourceLost:t.lost,listedFumbles:0,listedLost:0,confirmedFumbles:0,confirmedLost:0,unresolvedOwn:0,unresolvedOpponent:0,teamOnlyOpponent:0}]));
 const byName=new Map();for(const r of rows){if(!ids.has(r.team))throw Error('PLAYER_TEAM_SCOPE');const name=r.team+'|'+norm(r.name),a=byName.get(name)??[];a.push(r);byName.set(name,a);if(count(r.stats[f])&&r.stats[f]>0)observed.set(k(r),r.stats[f]);}
 for(const e of s.events){
  if(!ids.has(e.fumblingTeam)||!ids.has(e.recoveringTeam)||!['NAMED','REVIEW_CONFIRMED','TEAM_TOUCHBACK','IDENTITY_CONFLICT','PENALTY_PENDING'].includes(e.kind)||e.kind==='TEAM_TOUCHBACK'&&(e.recoverer!==null||e.fumblingTeam===e.recoveringTeam)||e.kind!=='TEAM_TOUCHBACK'&&!norm(e.recoverer))throw Error('EVENT_SCHEMA');
  const own=e.fumblingTeam===e.recoveringTeam,t=teamCounts[e.fumblingTeam],rec=teamCounts[e.recoveringTeam];t.listedFumbles++;if(!own)t.listedLost++;
  // Source names are only mapped with same-game, same-team exact normalized identity.
  const hits=e.recoverer===null?[]:byName.get(e.recoveringTeam+'|'+norm(e.recoverer))??[],status=pending.has(e.kind)?e.kind:e.kind==='TEAM_TOUCHBACK'?'TEAM_ONLY':hits.length===1?'EXACT_NAME_TEAM':'PLAYER_IDENTITY_UNRESOLVED';
  if(e.kind!=='PENALTY_PENDING'){t.confirmedFumbles++;if(!own)t.confirmedLost++;}
  if(status==='TEAM_ONLY')rec.teamOnlyOpponent++;
  else if(status==='EXACT_NAME_TEAM'){const q=k(hits[0]);namedAll.set(q,(namedAll.get(q)??0)+1);if(!own)namedOpp.set(q,(namedOpp.get(q)??0)+1);}
  else if(own)rec.unresolvedOwn++;else rec.unresolvedOpponent++;
  eventDetails.push({line:e.line,kind:e.kind,own,status,playerKey:status==='EXACT_NAME_TEAM'?hits[0].playerKey:null,recoverer:e.recoverer,recoveringTeam:e.recoveringTeam,fumblingTeam:e.fumblingTeam});
 }
 const sides=p.teams.map(t=>{const c=teamCounts[t.id],o=teamCounts[p.teams.find(q=>q.id!==t.id).id],prefix=t.id+'|',filter=m=>new Map([...m].filter(([x])=>x.startsWith(prefix))),obs=filter(observed),all=filter(namedAll),opp=filter(namedOpp),lostComplete=o.confirmedLost===o.sourceLost&&o.listedLost===o.sourceLost,ownComplete=c.confirmedFumbles===c.sourceFumbles&&c.listedFumbles===c.sourceFumbles;
  return {team:t.id,...c,opponentLostReconciled:lostComplete,ownFumblesReconciled:ownComplete,opponentRecoveryWitnessesComplete:lostComplete&&c.unresolvedOpponent===0,allRecoveryWitnessesComplete:lostComplete&&ownComplete&&c.unresolvedOpponent===0&&c.unresolvedOwn===0,archivePositivePlayers:obs.size,opponentNamedPlayers:opp.size,allNamedPlayers:all.size,observedPositiveSetMatchesOpponent:equalMaps(obs,opp),observedPositiveSetMatchesAll:equalMaps(obs,all),ownRecoveryNamedPlayersNotRecorded:[...all].filter(([k,v])=>v>(opp.get(k)??0)&&v>(obs.get(k)??0)).length,observedPositiveWithoutExactWitness:[...obs].filter(([k,v])=>(all.get(k)??0)<v).length};});
 const mapped=eventDetails.filter(e=>e.status==='EXACT_NAME_TEAM');return {gameId:p.gameId,source:p.source,eventWitnesses:s.events.length,exactNamedWitnesses:mapped.length,ownExactNamedWitnesses:mapped.filter(e=>e.own).length,namedOpponentWitnesses:mapped.filter(e=>!e.own).length,teamOnlyOpponentWitnesses:eventDetails.filter(e=>e.status==='TEAM_ONLY').length,unresolved:eventDetails.filter(e=>!['TEAM_ONLY','EXACT_NAME_TEAM'].includes(e.status)),sides,eventDetails};
}
function run(){
 const a=loadAll(),out=[];if(fixed.pilot.length!==6||witnesses.games.length!==6||new Set(witnesses.games.map(g=>g.gameId)).size!==6)throw Error('FROZEN_PILOT_SCOPE');
 for(const p of fixed.pilot){const s=witnesses.games.find(g=>g.gameId===p.gameId),{g,raw,rows}=archiveGame(a,p.gameId),ts=sourceTeamStats(raw,g);if(!s||g.date!==p.date||p.teams.some(t=>![g.home,g.away].includes(t.id)||t.lost!==ts?.teams[t.id]?.['Team fumbles lost']||t.score!==Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t.id)?.score)))throw Error('PILOT_GAME_IDENTITY');
  out.push(examine(p,s,rows));}
 const sides=out.flatMap(r=>r.sides),opp=sides.filter(s=>s.opponentRecoveryWitnessesComplete),all=sides.filter(s=>s.allRecoveryWitnessesComplete),report={contract:'ncaaf-recovery-definition-pilot-v1',games:out.length,officialFumbles:fixed.pilot.flatMap(x=>x.teams).reduce((n,t)=>n+t.fumbles,0),witnesses:out.reduce((n,r)=>n+r.eventWitnesses,0),ownExactNamedWitnesses:out.reduce((n,r)=>n+r.ownExactNamedWitnesses,0),namedOpponentWitnesses:out.reduce((n,r)=>n+r.namedOpponentWitnesses,0),teamOnlyOpponentWitnesses:out.reduce((n,r)=>n+r.teamOnlyOpponentWitnesses,0),opponentCompleteSides:opp.length,opponentCompleteSidesMatchingArchive:opp.filter(s=>s.observedPositiveSetMatchesOpponent).length,allCompleteSides:all.length,allCompleteSidesMatchingArchive:all.filter(s=>s.observedPositiveSetMatchesAll).length,results:out,sourceRequests:0,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,projection_enabled:false,calibrationVerified:false,bulkCollectionAuthorized:false,limitations:['Named witnesses are cross-source research only; no independently verified provider-wide recovery definition.','Matching positive sets is not proof that absent player values are zeros.','An incomplete play ledger, penalty or conflicting recovery identity stays unresolved.','Own-team fumble recovery and defensive opponent recovery are evaluated separately.']};fs.mkdirSync('.ncaaf-school-evidence',{recursive:true});fs.writeFileSync('.ncaaf-school-evidence/recovery-definition-pilot-v1.json',JSON.stringify(report));console.log('NCAAF_RECOVERY_DEFINITION_PILOT_V1',JSON.stringify({...report,results:out.map(({eventDetails,...r})=>r)}));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={examine};
