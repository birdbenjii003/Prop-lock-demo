'use strict';
// Prior verified school role evidence, not snaps. Role-based workload adjustment remains research-only.
const {compare}=require('./prop-lock-ncaaf-defensive-opportunity-v1.cjs');
const stats=['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries'];
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),day=d=>Date.parse(d)/86400000,mean=a=>a.reduce((n,v)=>n+v,0)/a.length;
const known=x=>['DEFENSE_STARTER','LISTED_SUBSTITUTE_DEFENSIVE_BOX'].includes(x);
function roleProfile(history,roles,asOf){
 const h=history.filter(r=>r.date<asOf&&day(asOf)-day(r.date)<=45).slice(-5),classified=h.map(r=>({gameId:r.gameId,date:r.date,role:roles.get(key(r))??null})),seen=classified.filter(x=>known(x.role));
 const last=classified.slice(-2);const forecastRole=seen.length>=3&&last.length===2&&known(last[0].role)&&last[0].role===last[1].role?last[0].role:null;
 return {observedGames:h.length,verifiedRoleGames:seen.length,unknownRoleGames:h.length-seen.length,starterGames:seen.filter(r=>r.role==='DEFENSE_STARTER').length,starterFraction:seen.length>=3?seen.filter(r=>r.role==='DEFENSE_STARTER').length/seen.length:null,latestRole:seen.at(-1)?.role??null,roleForecast:forecastRole,roleChange:seen.length>=2&&seen.at(-1).role!==seen.at(-2).role,priorThrough:seen.at(-1)?.date??null,history:classified,individualSnaps:null};
}
function build(rows,roles){
 const groups=new Map(),cases=[],roleChecks=[],diagnostics={},bump=k=>diagnostics[k]=(diagnostics[k]??0)+1;
 for(const r of rows)if(r.completed&&r.categories?.includes('defensive')){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));let prior=[],last=null;
  for(const r of a){
   if(last&&(r.team!==last.team||day(r.date)-day(last.date)>45||r.date===last.date))prior=[];
   const h=prior.filter(x=>x.date<r.date&&day(r.date)-day(x.date)<=45).slice(-5),profile=roleProfile(h,roles,r.date);
   if(h.length!==5||!profile.roleForecast){bump(h.length!==5?'INSUFFICIENT_PRIOR_APPEARANCES':'ROLE_PROOF_OR_CONTINUITY_MISSING');}
   else{
    const targetRole=roles.get(key(r));if(known(targetRole))roleChecks.push({date:r.date,gameId:r.gameId,playerKey:r.playerKey,predicted:profile.roleForecast,actual:targetRole,roleChanged:profile.roleChange,priorThrough:profile.priorThrough});
    const matching=h.filter(x=>roles.get(key(x))===profile.roleForecast);
    if(matching.length<2){bump('MATCHED_ROLE_HISTORY_MISSING');}
    else for(const stat of stats){
     if(!Number.isFinite(r.stats[stat])||r.stats[stat]<0||h.some(x=>!Number.isFinite(x.stats[stat])||x.stats[stat]<0))continue;
     const baseline=mean(h.map(x=>x.stats[stat])),recent=mean(h.slice(-3).map(x=>x.stats[stat])),roleMean=mean(matching.map(x=>x.stats[stat]));
     cases.push({date:r.date,gameId:r.gameId,team:r.team,playerKey:r.playerKey,stat,actual:r.stats[stat],baseline,recent,teamOpportunity:.5*baseline+.5*roleMean,priorStarterFraction:profile.starterFraction,roleForecast:profile.roleForecast,priorThrough:h.at(-1).date,rolePriorThrough:profile.priorThrough,matchedRoleGames:matching.length});
    }
   }
   prior.push(r);last=r;
  }
 }
 return {cases,roleChecks,diagnostics};
}
const enough=x=>x.cases>=100&&x.games>=30&&x.players>=20;
function evaluate(cal,hold){
 const compareRole=x=>{const m=compare(x),recentMAE=x.length?mean(x.map(r=>Math.abs(r.actual-r.recent))):null;return {...m,roleMAE:m.proxyMAE,recentMAE,incrementalVsRecent:recentMAE>0?(recentMAE-m.proxyMAE)/recentMAE:null};};
 const c=compareRole(cal),h=compareRole(hold),passes=x=>enough(x)&&x.improvement!==null&&x.improvement>=.01&&x.incrementalVsRecent!==null&&x.incrementalVsRecent>=.01,selected=passes(c);
 return {calibration:c,holdout:h,selectedOnCalibration:selected,status:!enough(c)||!enough(h)?'INSUFFICIENT_ROLE_HISTORY':!selected?'KEEP_BASELINE_ROLE_NO_INCREMENTAL_GAIN':passes(h)?'RETROSPECTIVE_ROLE_USAGE_GAIN':'KEEP_BASELINE_ROLE_HOLDOUT_NO_GAIN'};
}
function classify(a){
 const counts={};for(const r of a){const k=r.actual+'|'+r.predicted;counts[k]=(counts[k]??0)+1;}
 return {cases:a.length,games:new Set(a.map(x=>x.gameId)).size,players:new Set(a.map(x=>x.playerKey)).size,correct:a.filter(x=>x.actual===x.predicted).length,accuracy:a.length?mean(a.map(x=>Number(x.actual===x.predicted))):null,alwaysStarterAccuracy:a.length?mean(a.map(x=>Number(x.actual==='DEFENSE_STARTER'))):null,counts};
}
function run(){
 const fs=require('node:fs'),{loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json','utf8')),utah=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/utah-season-identity-v2.json','utf8')),previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/defensive-opportunity-v1.json','utf8'));
 if(previous.contract!=='ncaaf-defensive-opportunity-v1'||previous.matchedHistoricalCases!==31686||previous.retrospectiveGainScopes!==0||p.report.contract!=='ncaaf-school-participation-gamebook-v2'||utah.report.contract!=='ncaaf-utah-season-identity-v2')throw Error('VALIDATED_BASELINE_REQUIRED');
 const roles=new Map(),set=(k,v)=>{if(roles.has(k)&&roles.get(k)!==v)throw Error('SOURCE_ROLE_CONFLICT');roles.set(k,v);};
 for(const r of p.matches){if(r.participationRole==='defense')set(key(r),'DEFENSE_STARTER');else if(r.participationRole==='substitute'&&r.positiveDefenseAction)set(key(r),'LISTED_SUBSTITUTE_DEFENSIVE_BOX');}
 const before=roles.size,sourceRoleConflicts=[];
 // Only raw same-game normalized Utah starters; no retrospective identity backfill.
 for(const r of utah.proof)if(r.status==='SAME_GAME_EXACT_NORMALIZED'&&r.role==='DEFENSE_STARTER'){
  const k=key({gameId:r.gameId,team:'254',playerKey:'ncaaf:espn:'+r.id});
  if(!roles.has(k))set(k,'DEFENSE_STARTER');else if(roles.get(k)!=='DEFENSE_STARTER'){sourceRoleConflicts.push(k);roles.delete(k);}
 }
 const cases=[],checks=[],years=[];
 for(const year of [2024,2025]){const x=build(a[year].rows,roles);cases.push(...x.cases);checks.push(...x.roleChecks);years.push({year,cases:x.cases.length,roleContinuity:classify(x.roleChecks),diagnostics:x.diagnostics});}
 const scopes=stats.map(stat=>({stat,...evaluate(cases.filter(x=>x.stat===stat&&x.date.startsWith('2024')),cases.filter(x=>x.stat===stat&&x.date.startsWith('2025')))}));
 const report={contract:'ncaaf-defensive-role-usage-v1',schoolRoleRows:roles.size,additionalStrictUtahStarterRows:roles.size-before+sourceRoleConflicts.length,conflictingRoleRowsWithheld:sourceRoleConflicts.length,years,scopes,roleGainScopes:scopes.filter(x=>x.status==='RETROSPECTIVE_ROLE_USAGE_GAIN').length,individualSnapRows:0,paidRequests:0,publicRequests:0,canonicalScopesChanged:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,limitations:['School starter/substitute status is not playing time; unknown labels remain unknown. Only prior same-team role and observed defensive box history; current role is evaluated only, never an input.','Role-conditioned estimate shrinks 50% toward five-game baseline and must improve on both baseline and three-game recency control.','Retrospective source-selected cohorts; same 2025 season reused for exploratory role testing, not independent prospective calibration.']};
 fs.writeFileSync('.ncaaf-school-evidence/defensive-role-usage-v1.json',JSON.stringify(report));console.log('NCAAF_DEFENSIVE_ROLE_USAGE_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={roleProfile,build,evaluate,classify,key};
