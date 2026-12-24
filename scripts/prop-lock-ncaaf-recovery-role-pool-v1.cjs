'use strict';
// Distinct conditional pooled role research benchmark. Not a substitute for
// five-prior individual histories, market grading or prospective validation.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const {handler}=require('./prop-lock-ncaaf-turnover-final-gap-plan-v1.cjs');
const {eligible}=require('./prop-lock-ncaaf-participant-target-plan-v1.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),pair=r=>JSON.stringify([r.team,r.playerKey]),day=r=>Date.parse(r.date)/86400000;
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
const defend=r=>r.completed===true&&r.categories.includes('defensive')&&['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive Interceptions','Defensive TDs'].some(s=>Number.isFinite(r.stats[s])&&r.stats[s]>0);
function observedRole(r){const h=handler(r),d=defend(r);return h&&d?'BOTH':h?'BALL_HANDLER':d?'DEFENDER':null;}
function roles(rows){
 const sorted=[...rows].sort((a,b)=>day(a)-day(b)),history=new Map(),out=new Map();
 for(let i=0;i<sorted.length;){let j=i+1;while(j<sorted.length&&day(sorted[j])===day(sorted[i]))j++;
  const same=sorted.slice(i,j);
  for(const r of same){const prior=(history.get(r.playerKey)??[]).filter(x=>x.team===r.team&&day(r)-day(x)<=45).slice(-3),labels=prior.map(observedRole);
   if(prior.length===3&&labels[0]!==null&&labels.every(x=>x===labels[0]))out.set(key(r),{role:labels[0],priorThrough:day(prior.at(-1))});
  }
  for(const r of same){let h=history.get(r.playerKey)??[];if(h.length&&h.at(-1).team!==r.team)h=[];h.push(r);history.set(r.playerKey,h.slice(-3));}i=j;
 }
 return out;
}
const mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
const ready=a=>a.length>=50&&new Set(a.map(p=>p.gameId)).size>=10&&new Set(a.map(p=>p.playerKey)).size>=20;
function pooled(rows,proofs,cutoff,phase){
 const roleMap=roles(rows),selected=proofs.filter(p=>roleMap.has(key(p))).map(p=>({...p,...roleMap.get(key(p))})).sort((a,b)=>day(a)-day(b)),groups=new Map(),all=[],cases=[],diagnostics={};
 for(let i=0;i<selected.length;){let j=i+1;while(j<selected.length&&day(selected[j])===day(selected[i]))j++;
  const same=selected.slice(i,j);
  for(const r of same){
   const h=(groups.get(r.role)??[]).slice(-200),overall=all.slice(-200);
   if(r.priorThrough>=day(r))throw Error('ROLE_TIME_LEAK');
   if(day(r)>=cutoff&&ready(h)&&ready(overall)){
    const baseline=mean(h.map(x=>x.value)),generic=mean(overall.map(x=>x.value)),line=.25;
    cases.push({stat:'Fumbles Recovered',role:'PRIOR_ROLE_'+r.role,playerKey:r.playerKey,game:r.gameId,period:day(r),priorThrough:day(h.at(-1)),phase,baseline,usage:null,actual:r.value,line,outcome:Number(r.value>line),rawProbability:(h.filter(x=>x.value>line).length+1)/(h.length+2),generic});
   }else if(day(r)>=cutoff){const k=r.role+'|PRIOR_POOL_INSUFFICIENT';diagnostics[k]=(diagnostics[k]??0)+1;}
  }
  for(const r of same){const h=groups.get(r.role)??[];h.push(r);groups.set(r.role,h.slice(-200));all.push(r);}i=j;
 }
 return {cases,roleConfirmed:selected.length,diagnostics};
}
function targets(archive,proofs,exclude,cutoff,max=14){
 const selected=proofs.map(r=>({gameId:r.gameId,team:r.team,playerKey:r.playerKey,date:r.date})),known=new Set(selected.map(pair)),base=eligible(selected,cutoff),byGame=new Map(),have=new Set(selected.map(key));
 for(const r of archive.rows)if(!exclude.has(r.gameId)&&!have.has(key(r))&&known.has(pair(r))&&played(r)){
  const a=byGame.get(r.gameId)??[];a.push({gameId:r.gameId,team:r.team,playerKey:r.playerKey,date:r.date});byGame.set(r.gameId,a);
 }
 const eventual=eligible([...selected,...[...byGame.values()].flat()],cutoff),pool=[...selected],left=new Set(byGame.keys()),games=new Map(archive.games.map(g=>[g.id,g])),chosen=[];let current=base;
 for(let i=0;i<max&&left.size;i++){
  let best=null;for(const id of left){const a=byGame.get(id),after=eligible([...pool,...a],cutoff),gain=[...after].filter(g=>!current.has(g)).length,score=gain*1000+(eventual.has(id)?100:0)+a.length;if(!best||score>best.score||score===best.score&&id<best.id)best={id,a,after,gain,score};}
  if(!best||best.gain===0&&!eventual.has(best.id))break;
  left.delete(best.id);pool.push(...best.a);current=best.after;const g=games.get(best.id);chosen.push({gameId:g.id,date:g.date,home:g.home,away:g.away,hypotheticalGain:best.gain,knownParticipants:best.a.length,projectedEligibleGames:current.size});if(current.size>=36)break;
 }
 return {baselineGames:base.size,maximumHypotheticalGames:eventual.size,projectedGames:current.size,selected:chosen};
}
function run(){
 const a=loadAll(),q=read('full-recovery-budget-v1'),tot=read('school-turnover-totals-v1'),last=read('final-fumble-books-v1');
 if(q.report.games!==153||q.report.verifiedOutcomesAdded!==0||q.report.teamStates['BOX_SCHOOL_AND_OWN_EVENT|CAP_EXHAUSTED']!==173||q.proofs.BOX_SCHOOL_AND_OWN_EVENT.length!==5947)throw Error('VALIDATED_RECOVERY_SCOPE');
 // Use stricter box/school-only cohort for primary pool, event augmentation
 // is a separately reported sensitivity analysis.
 const results=[],plans=[];
 for(const mode of ['BOX_SCHOOL_ONLY','BOX_SCHOOL_AND_OWN_EVENT']){
  const cases=[],byYear=[];
  for(const year of [2024,2025]){
   const archive=a[year],proofs=q.proofs[mode].filter(r=>r.date.startsWith(String(year))),cutoff=buildCases('NCAAF',{rows:overlay(archive.rows,proofs)}).split.calibration;
   const p=pooled(archive.rows,proofs,cutoff,year===2024?'CALIBRATION':'HOLDOUT');cases.push(...p.cases);byYear.push({year,roleConfirmed:p.roleConfirmed,cases:p.cases.length,diagnostics:p.diagnostics});
   if(mode==='BOX_SCHOOL_AND_OWN_EVENT'){
    const exclude=new Set([...tot.reports.map(r=>r.id),...last.reports.map(r=>r.id),...tot.report.failures.map(r=>r.id),...last.report.failures.map(r=>r.id)]);
    const plan=targets(archive,proofs,exclude,cutoff);if(plan.baselineGames!==(year===2024?7:9))throw Error('BASELINE_MISMATCH');
    for(const r of plan.selected){const {raw}=archiveGame(a,r.gameId);r.teams=raw.header.competitions[0].competitors.map(c=>({id:c.team.id,name:c.team.displayName,score:c.score}));}
    plans.push({year,...plan});
   }
  }
  const scopes=evaluate(cases).map(r=>{const h=cases.filter(x=>x.phase==='HOLDOUT'&&x.role===r.role);return {...r,coverage:{calibrationGames:new Set(cases.filter(x=>x.phase==='CALIBRATION'&&x.role===r.role).map(x=>x.game)).size,calibrationPlayers:new Set(cases.filter(x=>x.phase==='CALIBRATION'&&x.role===r.role).map(x=>x.playerKey)).size},comparison:h.length?{pairedCases:h.length,rolePoolMAE:mean(h.map(x=>Math.abs(x.actual-x.baseline))),genericPoolMAE:mean(h.map(x=>Math.abs(x.actual-x.generic)))}:null};});
  results.push({mode,byYear,scopes,measuredScopes:scopes.filter(r=>r.metrics).length});
 }
 const report={contract:'ncaaf-recovery-role-pool-v1',results,plans,verifiedOutcomesAdded:0,sourceRequests:0,paidRequests:0,projection_enabled:false,calibrationVerified:false,limitations:['Different model from individual five-observation baseline. Player role assigned from three strictly earlier same-team appearances; no target-game role used to classify.','Outcome-conditioned exact-bound cohort; synthetic lines, not independent prospective validation.','Same 100 cases, 30 games, 20 players per partition; additional prior pooled support required.','Targets are optimistic identity dates only, not verified player results.']};
 fs.writeFileSync('.ncaaf-school-evidence/recovery-role-pool-v1.json',JSON.stringify(report));console.log('NCAAF_RECOVERY_ROLE_POOL',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={observedRole,roles,pooled,targets};
