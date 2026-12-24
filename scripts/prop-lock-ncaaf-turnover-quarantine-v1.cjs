'use strict';
// Conservative attribution cleanup, no stat outcomes or market grades.
const fs=require('node:fs');
function repair(events,candidates){
 const by=new Map(events.map(e=>[e.id,e])),groups=new Map(),blocked=new Set(),duplicate=new Set(),reasons={};
 const bump=(k)=>{reasons[k]=(reasons[k]??0)+1;};
 for(const e of events){
  const k=JSON.stringify([e.id.slice(0,-2),e.text,e.type]);
  const a=groups.get(k)??[];a.push(e.id);groups.set(k,a);
 }
 for(const a of groups.values())if(a.length>1)for(const id of a)duplicate.add(id);
 const pairs=new Map();
 for(const c of candidates){const a=pairs.get(c.playId)??{};if(a[c.role])throw Error('DUPLICATE_ROLE');a[c.role]=c;pairs.set(c.playId,a);}
 const keep=[];
 for(const c of candidates){
  const e=by.get(c.playId);if(!e)throw Error('MISSING_EVENT');
  if(duplicate.has(e.id)){bump('DUPLICATE_TEXT_ID_FAMILY');continue;}
  const a=pairs.get(e.id);
  // A completed pass followed by a fumble does not establish the passer
  // as the ball carrier at the moment of the fumble. Keep recovery separate.
  if(/\bpass complete to\b/i.test(e.text)&&['fumbler','opposing_recovery_pair'].includes(c.role)){bump('COMPLETED_PASS_FUMBLE_ACTOR_UNCERTAIN');continue;}
  if(/^Fumble Recovery \(Own\)$/i.test(e.type)){
   if(c.role==='opposing_recovery_pair'){bump('OWN_RECOVERY_CONTRADICTS_OPPOSING_PAIR');continue;}
   if(c.role==='recoverer'){bump('OWN_RECOVERY_SEPARATE_NOT_DEFENSIVE');continue;}
  }
  // Opposing pair depends on surviving both its actors. For own recovery
  // the preceding rule already removed the pair.
  if(c.role==='opposing_recovery_pair'&&(!a.fumbler||!a.recoverer))throw Error('PAIR_WITNESS_MISSING');
  keep.push(c);
 }
 return {keep,reasons};
}
function run(){
 const {loadAll,archiveGame,plan}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{plays}=require('./prop-lock-ncaaf-turnover-identity-v2.cjs'),{auditGame}=require('./prop-lock-ncaaf-turnover-conflict-audit-v1.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs');
 const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
 const q=read('turnover-identity-v2'),ids=read('school-roster-identity-probe-v2'),books=read('gamebook-expansion-v19'),previous=read('turnover-conflict-audit-v1'),a=loadAll();
 if(q.report.contract!=='ncaaf-turnover-identity-v2'||q.candidates.length!==396||previous.report.contract!=='ncaaf-turnover-conflict-audit-v1'||previous.report.excessRows!==5||previous.report.verifiedOutcomesAdded!==0||ids.report.matchedReports!==102)throw Error('PRIOR_CONFLICT_AUDIT_REQUIRED');
 const planned=new Set(plan(a,books).map(r=>r.gameId)),games=new Set(ids.results.map(r=>r.gameId));
 if(games.size!==102||[...games].some(id=>!planned.has(id)))throw Error('SCOPE_CONFLICT');
 const states={},reasons={},excess=[],kept=[];
 for(const id of games){
  const {g,raw,rows}=archiveGame(a,id),ev=plays(raw),source=sourceTeamStats(raw,g);if(!source)throw Error('TEAM_STATS_MISSING');
  const prior=q.candidates.filter(c=>c.gameId===id),r=repair(ev,prior);kept.push(...r.keep);
  for(const [k,v] of Object.entries(r.reasons))reasons[k]=(reasons[k]??0)+v;
  const x=auditGame(g,ev,rows,books.candidateRows.filter(r=>r.gameId===id),r.keep,source.teams);
  for(const [k,v] of Object.entries(x.states))states[k]=(states[k]??0)+v;excess.push(...x.excess);
 }
 const report={contract:'ncaaf-turnover-quarantine-v1',games:games.size,priorCandidates:q.candidates.length,retainedCandidates:kept.length,quarantinedCandidates:q.candidates.length-kept.length,reasons,states,priorExcessRows:previous.report.excessRows,remainingExcessRows:excess.length,verifiedOutcomesAdded:0,missingValuesInferred:false,projection_enabled:false,calibrationVerified:false,sourceRequests:0,paidRequests:0,limitations:['Duplicate ID-family candidates all withheld, not counted as one unverified event.','Completed-pass fumbles and own recoveries are not graded; those exclusions can increase missing coverage.']};
 fs.writeFileSync('.ncaaf-school-evidence/turnover-quarantine-v1.json',JSON.stringify({report,candidates:kept,excess}));
 console.log('NCAAF_TURNOVER_QUARANTINE',JSON.stringify(report));console.log('NCAAF_TURNOVER_REMAINING_EXCESS',JSON.stringify(excess.slice(0,10)));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={repair};
