'use strict';
// Offline planning only. Implied totals are algebraic targets, never evidence.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {eligible}=require('./prop-lock-ncaaf-participant-target-plan-v1.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),count=x=>Number.isSafeInteger(x)&&x>=0;
function requiredOwnTotal(ownLost,oppLost,box){
 if(![ownLost,oppLost,box].every(count)||box<oppLost)return null;
 return ownLost+box-oppLost;
}
function sideTarget(g,team,rows,ts){
 const opp=team===g.home?g.away:g.home,ownLost=ts?.teams[team]?.['Team fumbles lost'],oppLost=ts?.teams[opp]?.['Team fumbles lost'];
 const rs=rows.filter(r=>r.team===team),stat='Fumbles Recovered',explicit=rs.filter(r=>Object.hasOwn(r.stats,stat));
 if(explicit.some(r=>!count(r.stats[stat])))return null;
 const box=explicit.reduce((n,r)=>n+r.stats[stat],0),required=requiredOwnTotal(ownLost,oppLost,box);
 if(required===null||required>10)return null;
 return {team,ownLost,oppLost,box,requiredOwnTotal:required,rows:rs.filter(played).map(r=>({gameId:g.id,team,playerKey:r.playerKey,date:r.date}))};
}
function rank(archive,proofs,excluded,lookup,max=10){
 const seen=new Set(proofs.map(key)),byGame=new Map(),groups=new Map();
 for(const g of archive.games){
  if(excluded.has(g.id))continue;
  const {raw,rows}=lookup(g.id),ts=sourceTeamStats(raw,g);
  const sides=[g.home,g.away].map(t=>sideTarget(g,t,rows,ts)).filter(Boolean);
  const candidates=sides.flatMap(s=>s.rows.filter(r=>!seen.has(key(r))));
  if(!candidates.length)continue;
  const names=Object.fromEntries(raw.header.competitions[0].competitors.map(c=>[c.team.id,c.team.displayName]));
  byGame.set(g.id,{game:g,sides:sides.map(({rows,...z})=>({...z,possibleRows:rows.length})),rows:candidates,names});
  for(const t of [g.home,g.away]){const v=groups.get(t)??[];v.push(g.id);groups.set(t,v);}
 }
 const pool=[...proofs],used=new Set(),chosen=[],baseline=eligible(proofs,-Infinity);let current=baseline;
 for(let i=0;i<max;i++){
  let best=null;
  for(const [team,ids0] of groups){
   const ids=ids0.filter(id=>!used.has(id));if(ids.length<3)continue;
   const rows=ids.flatMap(id=>byGame.get(id).rows),after=eligible([...pool,...rows],-Infinity),gain=[...after].filter(id=>!current.has(id)).length;
   const score=gain*100000+ids.length*100+rows.length;
   if(!best||score>best.score||score===best.score&&team<best.team)best={team,ids,rows,after,gain,score};
  }
  if(!best)break;
  best.ids.forEach(id=>used.add(id));pool.push(...best.rows);current=best.after;
  chosen.push({team:best.team,name:byGame.get(best.ids[0]).names[best.team],hypotheticalNewGames:best.gain,hypotheticalTotalGames:current.size,gameTargets:best.ids.map(id=>{const x=byGame.get(id);return {id,date:x.game.date,opponents:x.names,sides:x.sides};})});
 }
 return {baselineIdentityDateGames:baseline.size,plausibleCandidateGames:byGame.size,hypotheticalGames:current.size,chosen};
}
function run(){
 const a=loadAll(),q=read('full-recovery-budget-v1'),target=read('recovery-target-totals-v1'),school=read('school-turnover-totals-v1'),last=read('final-fumble-books-v1'),batches=[1,2,3,4,5].map(n=>read('recovery-season-notes-v'+n));
 if(q.report.games!==153||target.added.length!==421||JSON.stringify(batches.map(x=>x.added.length))!=='[512,154,1442,2578,2151]'||batches.some(x=>x.report.verifiedOutcomesAdded!==0))throw Error('PRIOR_SCOPE');
 const oldIds=new Set([...school.reports,...last.reports].map(r=>r.id));for(const s of require('./prop-lock-ncaaf-recovery-target-totals-v1.json'))oldIds.add(s.gameId);
 for(const x of batches)for(const r of [...x.report.diagnostics,...x.report.failures])if(r.id)oldIds.add(r.id);
 const proofs=[...q.proofs.BOX_SCHOOL_AND_OWN_EVENT,...target.added,...batches.flatMap(x=>x.added)];
 if(new Set(proofs.map(key)).size!==proofs.length)throw Error('DUPLICATE_PROOF');
 const years=[2024,2025].map(year=>({year,...rank(a[year],proofs.filter(r=>r.date.startsWith(String(year))),oldIds,id=>archiveGame(a,id))}));
 const report={contract:'ncaaf-recovery-cap-target-plan-v2',years,planningOnly:true,paidRequests:0,sourceRequests:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,limitations:['A box count below opponent fumbles lost cannot exhaust a full cap using only current box witnesses, regardless of own total. Other disjoint witnesses could still be available.','Required own fumble totals are algebraic targets, never observed values or predictions. An official source, exact game identity and actual cap equality are required.','Coverage projections use identity/date only; the original chronological benchmark remains authoritative.']};
 fs.writeFileSync('.ncaaf-school-evidence/recovery-cap-target-plan-v2.json',JSON.stringify(report));console.log('NCAAF_RECOVERY_CAP_TARGET_PLAN_V2',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={requiredOwnTotal,sideTarget,rank};
