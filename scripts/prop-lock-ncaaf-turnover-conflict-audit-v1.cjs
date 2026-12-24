'use strict';
// Offline cross-check of previously retained candidates, independent school
// scorebook fields, and ESPN positive box counts. Never impute or promote.
const fs=require('node:fs');
const key=(...a)=>JSON.stringify(a),integer=x=>Number.isSafeInteger(x)&&x>=0;
function auditGame(g,events,box,school,candidates,teamStats){
 const eventMap=new Map(events.map(e=>[e.id,e])),byEvent=new Map(),seen=new Set(),counts=new Map(),states={},excess=[];
 const inc=(k)=>{states[k]=(states[k]??0)+1;};
 const record=(role,team,id)=>{const k=key(role,team,id);counts.set(k,(counts.get(k)??0)+1);};
 for(const c of candidates){
  const e=eventMap.get(c.playId),k=key(c.playId,c.role);
  if(c.gameId!==g.id||!e||e.conflict||!['interception','fumbler','recoverer','opposing_recovery_pair'].includes(c.role)||![g.home,g.away].includes(c.team)||!/^\d+$/.test(c.playerId)||seen.has(k))throw Error('EVENT_CANDIDATE_CONFLICT');
  seen.add(k);const a=byEvent.get(c.playId)??{};a[c.role]=c;byEvent.set(c.playId,a);record(c.role,c.team,c.playerId);
 }
 for(const [pid,a] of byEvent){
  if(a.opposing_recovery_pair){
   if(!a.fumbler||!a.recoverer||a.fumbler.team===a.recoverer.team||a.opposing_recovery_pair.team!==a.fumbler.team||a.opposing_recovery_pair.playerId!==a.fumbler.playerId)throw Error('INVALID_RECOVERY_PAIR');
   record('opposing_recoverer',a.recoverer.team,a.recoverer.playerId);
  }
 }
 const compare=(source,role,r,expected,onlyPositive)=>{
  if(!integer(expected)||onlyPositive&&expected===0)return;
  const id=String(r.playerId??r.playerKey.replace(/^ncaaf:espn:/,'')),actual=counts.get(key(role,r.team,id))??0;
  if(expected===0&&actual===0)return; // no inferred zeros
  const state=actual===expected?'MATCH':actual<expected?'SHORT':'EXCESS';inc(source+'|'+role+'|'+state);
  if(state==='EXCESS'){
   const relevant=[...byEvent].filter(([pid,a])=>{const c=role==='opposing_recoverer'?a.opposing_recovery_pair&&a.recoverer:a[role];return c?.team===r.team&&c?.playerId===id;}).map(([pid])=>({playId:pid,text:eventMap.get(pid).text,type:eventMap.get(pid).type}));
   excess.push({gameId:g.id,source,role,team:r.team,playerId:id,expected,actual,events:relevant});
  }
 };
 for(const r of box)for(const [role,stat] of [['interception','Defensive Interceptions'],['fumbler','Fumbles'],['recoverer','Fumbles Recovered'],['opposing_recovery_pair','Fumbles Lost']])compare('ESPN_BOX',role,r,r.stats[stat],true);
 for(const r of school){compare('SCHOOL_BOOK','interception',r,r.interceptions,false);compare('SCHOOL_BOOK','opposing_recoverer',r,r.defensiveRecoveries,false);}
 const s=new Map(school.map(r=>[key(r.team,r.playerKey.replace(/^ncaaf:espn:/,'')),r]));
 for(const [pid,a] of byEvent){
  if(a.interception){const c=a.interception,r=s.get(key(c.team,c.playerId));inc('interception_school_witness|'+(!r?'MISSING':r.interceptions>0?'POSITIVE':'EXPLICIT_ZERO'));}
  if(a.opposing_recovery_pair){const c=a.recoverer,r=s.get(key(c.team,c.playerId));inc('opposing_recovery_school_witness|'+(!r?'MISSING':r.defensiveRecoveries>0?'POSITIVE':'EXPLICIT_ZERO'));}
 }
 return {states,excess};
}
function run(){
 const {loadAll,archiveGame,plan}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{plays}=require('./prop-lock-ncaaf-turnover-identity-v2.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs');
 const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
 const q=read('turnover-identity-v2'),ids=read('school-roster-identity-probe-v2'),books=read('gamebook-expansion-v19'),a=loadAll();
 if(q.report.contract!=='ncaaf-turnover-identity-v2'||q.report.games!==102||q.report.verifiedOutcomesAdded!==0||q.report.projection_enabled!==false||ids.report.matchedReports!==102||ids.results.length!==102||q.candidates.length!==396)throw Error('VERIFIED_TURNOVER_CACHE_REQUIRED');
 const planned=new Set(plan(a,books).map(r=>r.gameId)),games=new Set(ids.results.map(r=>r.gameId));
 if(games.size!==102||[...games].some(g=>!planned.has(g))||q.candidates.some(c=>!games.has(c.gameId)))throw Error('SCOPE_CONFLICT');
 const candidates=new Set(ids.identityCandidates.map(r=>key(r.gameId,r.team,String(r.playerId))));if(q.candidates.some(c=>!candidates.has(key(c.gameId,c.team,c.playerId))))throw Error('SOURCE_IDENTITY_CONFLICT');
 const all={},excess=[];
 for(const id of games){
  const {g,raw,rows}=archiveGame(a,id),s=sourceTeamStats(raw,g);if(!s)throw Error('TEAM_STATS_MISSING');
  const x=auditGame(g,plays(raw),rows,books.candidateRows.filter(r=>r.gameId===id),q.candidates.filter(c=>c.gameId===id),s.teams);
  for(const [k,v] of Object.entries(x.states))all[k]=(all[k]??0)+v;
  excess.push(...x.excess);
 }
 const report={contract:'ncaaf-turnover-conflict-audit-v1',games:games.size,states:all,excessRows:excess.length,verifiedOutcomesAdded:0,missingValuesInferred:false,projection_enabled:false,calibrationVerified:false,sourceRequests:0,paidRequests:0};
 fs.writeFileSync('.ncaaf-school-evidence/turnover-conflict-audit-v1.json',JSON.stringify({report,excess}));
 console.log('NCAAF_TURNOVER_CONFLICT_AUDIT',JSON.stringify(report));console.log('NCAAF_TURNOVER_EXCESS_EXAMPLES',JSON.stringify(excess.slice(0,12)));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={auditGame};
