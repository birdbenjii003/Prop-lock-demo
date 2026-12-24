'use strict';
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {extend}=require('./prop-lock-ncaaf-participant-shadow-v3.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {eligible}=require('./prop-lock-ncaaf-participant-target-plan-v1.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {buildCases}=require('./prop-lock-multisport-calibration.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),pair=r=>JSON.stringify([r.team,r.playerKey]);
const handler=r=>r?.completed===true&&['Passing Attempts','Carries','Receptions','Kick Returns','Punt Returns'].some(s=>Number.isFinite(r.stats[s])&&r.stats[s]>0);
function plan(archive,selected,bookIds,cutoff,max=10){
 const known=new Set(selected.map(pair)),base=eligible(selected,cutoff),byGame=new Map();
 for(const r of archive.rows){if(bookIds.has(r.gameId)||!known.has(pair(r))||!played(r))continue;const a=byGame.get(r.gameId)??[];a.push(r);byGame.set(r.gameId,a);}
 const games=new Map(archive.games.map(g=>[g.id,g])),chosen=[],pool=[...selected],remaining=new Set(byGame.keys());let current=base;
 const eventual=eligible([...pool,...[...byGame.values()].flat()],cutoff);
 for(let step=0;step<max&&remaining.size;step++){
  let best=null;for(const id of remaining){const r=byGame.get(id),after=eligible([...pool,...r],cutoff),gain=[...after].filter(x=>!current.has(x)).length,score=gain*1000+(eventual.has(id)?100:0)+r.length;if(!best||score>best.score||score===best.score&&id<best.id)best={id,score,gain,after,r};}
  if(!best||best.gain===0&&!eventual.has(best.id))break;
  remaining.delete(best.id);pool.push(...best.r);current=best.after;const g=games.get(best.id);chosen.push({gameId:g.id,date:g.date,home:g.home,away:g.away,knownParticipants:best.r.length,hypotheticalNewEligibleGames:best.gain,projectedEligibleGames:current.size});if(current.size>=38)break;
 }
 return {baselineEligibleGames:base.size,projectedEligibleGames:current.size,selected:chosen};
}
function defensiveRecoveries(g,totals,candidates,participants,rows){
 const out=[];for(const [team,opp] of [[g.home,g.away],[g.away,g.home]]){
  const c=candidates.filter(r=>r.team===team),rs=rows.filter(r=>r.team===team),map=new Map(rs.map(r=>[key(r),r]));
  if(!Number.isSafeInteger(totals[opp]?.lost)||c.some(r=>!Number.isSafeInteger(r.defensiveRecoveries)||r.defensiveRecoveries<0)||c.reduce((n,r)=>n+r.defensiveRecoveries,0)!==totals[opp].lost)continue;
  // The independent school stat is opponent defensive recovery only. An
  // explicit conflicting all-recovery value is not overwritten.
  if(c.some(r=>!map.has(key(r))||Object.hasOwn(map.get(key(r)).stats,'Fumbles Recovered')&&map.get(key(r)).stats['Fumbles Recovered']!==r.defensiveRecoveries))continue;
  for(const r of c)if(participants.has(key(r)))out.push({gameId:g.id,team,date:g.date,playerKey:r.playerKey,stat:'Fumbles Recovered',value:r.defensiveRecoveries,proof:'SCHOOL_EXPLICIT_OPPONENT_RECOVERY_ONLY'});
 }
 return out;
}
function run(){
 const a=loadAll(),ids=read('school-roster-identity-probe-v2'),books=read('gamebook-expansion-v19'),prior=read('participation-gamebook-v2'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2'),school=read('school-turnover-totals-v1'),budget=read('turnover-budget-shadow-v1');
 if(school.report.verified!==145||school.report.verifiedOutcomesAdded!==0||budget.report.measuredScopes!==1||budget.report.verifiedOutcomesAdded!==0||ids.report.matchedReports!==102)throw Error('VALIDATED_SCOPE_REQUIRED');
 const base=extend(books.candidateRows,ids.identityCandidates,prior.matches,new Set(ids.results.map(x=>x.gameId))),participants=new Set([...base.match,...b1.newMatches,...b2.newMatches].map(key)),candidates=[...books.candidateRows,...b1.newCandidates,...b2.newCandidates];
 const handlers=new Set([...a[2024].rows,...a[2025].rows].filter(handler).map(key));
 const ball=[...school.proofs.filter(r=>r.stat==='Fumbles'&&handlers.has(key(r))),...budget.proofs.filter(r=>r.stat==='Fumbles Lost'&&handlers.has(key(r)))],recovery=[];
 for(const v of school.reports){const {g,rows}=archiveGame(a,v.id);recovery.push(...defensiveRecoveries(g,v.totals,candidates.filter(r=>r.gameId===g.id),participants,rows));}
 const evaluate=proofs=>transfer(...[2024,2025].map(y=>({games:a[y].games,rows:overlay(a[y].rows,proofs.filter(c=>c.date.startsWith(String(y))))})));
 const ballResults=evaluate(ball).results.filter(r=>['Fumbles','Fumbles Lost'].includes(r.stat)),defense=evaluate(recovery).results.filter(r=>r.stat==='Fumbles Recovered');
 const selected=school.proofs.filter(r=>r.stat==='Fumbles'&&r.date.startsWith('2024')),archive=a[2024],shadow=overlay(archive.rows,selected),split=buildCases('NCAAF',{rows:shadow}).split.calibration,bookIds=new Set([...school.reports.map(r=>r.id),...school.report.failures.map(r=>r.id)]),p=plan(archive,selected,bookIds,split);
 if(p.baselineEligibleGames!==26)throw Error('BASELINE_ELIGIBLE_GAME_MISMATCH');
 for(const r of p.selected){const {raw}=archiveGame(a,r.gameId);r.teams=raw.header.competitions[0].competitors.map(c=>({id:c.team.id,name:c.team.displayName,score:c.score}));}
 const report={contract:'ncaaf-turnover-final-gap-plan-v1',ballHandlerBenchmarks:ballResults,defensiveOpponentRecoveryOnly: defense.map(r=>({...r,scope:'OPPONENT_FUMBLE_RECOVERIES_ONLY_NOT_ALL_RECOVERIES'})),defensiveRecoveryRows:recovery.length,plan:p,verifiedOutcomesAdded:0,sourceRequests:0,paidRequests:0,calibrationVerified:false,projection_enabled:false,limitations:['Ball-handler cohort based on recorded action, not prospective workload.','Defensive opponent recovery is a narrower stat, never equivalent to the all-recovery market.','Target plan adds possible identity dates only, not outcomes.']};
 fs.writeFileSync('.ncaaf-school-evidence/turnover-final-gap-plan-v1.json',JSON.stringify(report));console.log('NCAAF_TURNOVER_FINAL_GAP_PLAN',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={handler,plan,defensiveRecoveries};
