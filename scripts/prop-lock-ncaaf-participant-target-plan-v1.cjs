'use strict';
// Planning only. Hypothetical rows are identities and dates, not stat values.
const fs=require('node:fs');
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
const day=r=>Date.parse(r.date)/86400000;
function eligible(rows,cutoff){
 const all=new Map(),out=new Set(),seen=new Set();
 for(const r of rows){if(seen.has(key(r)))throw Error('DUPLICATE_IDENTITY');seen.add(key(r));const a=all.get(r.playerKey)??[];a.push(r);all.set(r.playerKey,a);}
 for(const a of all.values()){
  a.sort((x,y)=>day(x)-day(y));let prior=[],last=null;
  for(let i=0;i<a.length;){let j=i+1;while(j<a.length&&day(a[j])===day(a[i]))j++;
   const g=a.slice(i,j),r=g[0];i=j;
   if(new Set(g.map(x=>x.team)).size!==1){prior=[];last=null;continue;}
   if(last&&(r.team!==last.team||day(r)-day(last)>45))prior=[];
   if(prior.length>=5&&day(r)>=cutoff)for(const x of g)out.add(x.gameId);
   prior.push(...g);prior=prior.slice(-5);last=r;
  }
 }
 return out;
}
function planTargets(archive,selected,bookIds,cutoff,max){
 const known=new Set(selected.map(r=>JSON.stringify([r.team,r.playerKey]))),base=eligible(selected,cutoff),byGame=new Map();
 for(const r of archive.rows){
  if(bookIds.has(r.gameId)||!known.has(JSON.stringify([r.team,r.playerKey]))||!r.categories?.includes('defensive')||!['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive Interceptions','Interception TDs'].some(s=>Number.isFinite(r.stats?.[s])&&r.stats[s]>0))continue;
  const a=byGame.get(r.gameId)??[];a.push({gameId:r.gameId,team:r.team,playerKey:r.playerKey,date:r.date});byGame.set(r.gameId,a);
 }
 const games=new Map(archive.games.map(g=>[g.id,g])),chosen=[],pool=[...selected],remaining=new Set(byGame.keys());
 let current=base;
 // Prefer newly eligible dates, then more known defenders; include low-gain
 // early games only if they can contribute to the joint candidate scope.
 const eventual=eligible([...pool,...[...byGame.values()].flat()],cutoff);
 for(let step=0;step<max&&remaining.size;step++){
  let best=null;
  for(const id of remaining){
   const r=byGame.get(id),after=eligible([...pool,...r],cutoff),gain=[...after].filter(x=>!current.has(x)).length;
   const score=gain*1000+(eventual.has(id)?100:0)+r.length;
   if(!best||score>best.score||score===best.score&&id<best.id)best={id,score,gain,after,r};
  }
  if(!best||best.gain===0&&!eventual.has(best.id))break;
  remaining.delete(best.id);pool.push(...best.r);current=best.after;
  const g=games.get(best.id);chosen.push({gameId:g.id,date:g.date,home:g.home,away:g.away,knownPositiveDefenders:best.r.length,hypotheticalNewEligibleGames:best.gain,projectedEligibleGames:current.size});
  if(current.size>=36)break;
 }
 return {baselineEligibleGames:base.size,maximumHypotheticalEligibleGames:eventual.size,projectedEligibleGames:current.size,selected:chosen};
}
function run(){
 const {loadAll,plan,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{extend}=require('./prop-lock-ncaaf-participant-shadow-v3.cjs'),{overlay}=require('./prop-lock-ncaaf-school-shadow-benchmark.cjs'),{buildCases}=require('./prop-lock-multisport-calibration.cjs');
 const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
 const a=loadAll(),books=read('gamebook-expansion-v19'),ids=read('school-roster-identity-probe-v2'),prior=read('participation-gamebook-v2'),v3=read('participant-shadow-v3');
 const bookIds=new Set(plan(a,books).map(r=>r.gameId)),complete=new Set(ids.results.map(r=>r.gameId));
 if(bookIds.size!==129||complete.size!==102||v3.contract!=='ncaaf-participant-shadow-v3'||v3.verifiedOutcomesAdded!==0||v3.results[0].scopes[0].coverage.calibration.games!==29||v3.results[0].scopes[0].coverage.evaluation.games!==22)throw Error('PRIOR_BENCHMARK_REQUIRED');
 const picked=extend(books.candidateRows,ids.identityCandidates,prior.matches,complete).match,years=[];
 for(const y of [2024,2025]){
  const selected=picked.filter(r=>r.date.startsWith(String(y))),shadow=overlay(a[y].rows,selected,()=>true),b=buildCases('NCAAF',{rows:shadow.rows}),p=planTargets(a[y],selected,bookIds,b.split.calibration,y===2024?5:15);
  const baseline=new Set(b.cases.filter(r=>r.stat==='Defensive Interceptions').map(r=>r.game));
  if(baseline.size!==p.baselineEligibleGames||baseline.size!==(y===2024?29:22))throw Error('PLANNING_GATE_MISMATCH');
  for(const r of p.selected){
   const {raw}=archiveGame(a,r.gameId);r.teams=raw.header.competitions[0].competitors.map(c=>({id:c.team.id,name:c.team.displayName,score:c.score}));
  }
  years.push({year:y,cutoff:b.split.calibration,...p});
 }
 const report={contract:'ncaaf-participant-target-plan-v1',years,planningOnly:true,verifiedOutcomesAdded:0,projection_enabled:false,sourceRequests:0,paidRequests:0,limitations:['Hypothetical identity-date additions only; no stat values inferred. Official source availability, score, names, stats and validated participation still required.']};
 fs.writeFileSync('.ncaaf-school-evidence/participant-target-plan-v1.json',JSON.stringify(report));console.log('NCAAF_PARTICIPANT_TARGET_PLAN',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={eligible,planTargets};
