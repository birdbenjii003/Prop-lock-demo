'use strict';
// Scope-isolated opponent recovery hypothesis validated on existing archive only.
// Canonical "Fumbles Recovered" semantics are not replaced.
const fs=require('node:fs'),path=require('node:path');
const {loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const {diagnostic}=require('./prop-lock-ncaaf-recovery-rare-event-v1.cjs');
const f='Fumbles Recovered',count=x=>Number.isSafeInteger(x)&&x>=0,key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),side=(g,t)=>g+'|'+t,own=r=>Object.hasOwn(r.stats,f),read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
const bump=(a,k,n=1)=>a[k]=(a[k]??0)+n;
function compare(g,t,rs,school,opponentLost,teamOnly=0,blocked=false){
 if(blocked)return {status:'KNOWN_IDENTITY_CONFLICT',proofs:[]};
 if(!count(opponentLost)||!count(teamOnly)||teamOnly>opponentLost)return {status:'MISSING_OR_INVALID_LOSS_TOTAL',proofs:[]};
 if(rs.some(r=>r.gameId!==g.id||r.team!==t||own(r)&&!count(r.stats[f]))||new Set(rs.map(key)).size!==rs.length)return {status:'BOX_ROW_CONFLICT',proofs:[]};
 const raw=new Map(rs.filter(own).map(r=>[key(r),r.stats[f]])),by=new Map(rs.map(r=>[key(r),r])),sc=new Map();
 for(const x of school){if(x.gameId!==g.id||x.team!==t||!count(x.defensiveRecoveries)||!by.has(key(x)))return {status:'SCHOOL_ROW_IDENTITY_CONFLICT',proofs:[]};const k=key(x);if(sc.has(k)&&sc.get(k)!==x.defensiveRecoveries)return {status:'SCHOOL_VALUE_CONFLICT',proofs:[]};sc.set(k,x.defensiveRecoveries);}
 const rawSum=[...raw.values()].reduce((a,v)=>a+v,0),schoolSum=[...sc.values()].reduce((a,v)=>a+v,0),budget=opponentLost-teamOnly;
 const rawPos=new Map([...raw].filter(([,v])=>v>0)),schoolPos=new Map([...sc].filter(([,v])=>v>0)),matchedPos=[...rawPos].filter(([k,v])=>schoolPos.get(k)===v).length;
 const meta={rawSum,schoolSum,budget,teamOnly,rawPositive:rawPos.size,schoolPositive:schoolPos.size,matchedPositive:matchedPos,schoolRows:sc.size,schoolComplete:sc.size>0&&schoolSum===budget&&[...schoolPos].every(([k,v])=>rawPos.get(k)===v)&&rawPos.size===schoolPos.size};
 // An absent raw value cannot itself establish zero. Explicit conflicting school values, or a school-positive omitted from raw, are withheld.
 if([...sc].some(([k,v])=>raw.has(k)?raw.get(k)!==v:v>0)||schoolSum>budget)return {...meta,status:'CROSS_SOURCE_PLAYER_CONFLICT',proofs:[]};
 if(rawSum!==budget)return {...meta,status:rawSum>budget?'RAW_EXCEEDS_OPPONENT_BUDGET':'OPPONENT_BUDGET_NOT_EXHAUSTED',proofs:[]};
 const proofs=rs.filter(played).map(r=>({gameId:g.id,team:t,date:g.date,playerKey:r.playerKey,stat:f,value:raw.get(key(r))??0,proof:raw.has(key(r))?'OPPONENT_BUDGET_EXPLICIT_BOX':'OPPONENT_BUDGET_EXHAUSTED_ZERO_BOUND'}));
 return {...meta,status:'OPPONENT_BUDGET_EXHAUSTED',proofs,recoveryOnlyPositiveExcluded:rs.filter(r=>!played(r)&&(raw.get(key(r))??0)>0).length};
}
function stage(a,school,pilot){const result=[],all=[],cross=[],sideReports=[];
 const schoolGames=new Map();for(const r of school){const k=side(r.gameId,r.team),v=schoolGames.get(k)??[];v.push(r);schoolGames.set(k,v);}
 const blocked=new Set(),teamOnly=new Map();for(const p of pilot.results){for(const s of p.sides)if(s.teamOnlyOpponent>0&&s.opponentRecoveryWitnessesComplete&&s.observedPositiveSetMatchesOpponent)teamOnly.set(side(p.gameId,s.team),s.teamOnlyOpponent);for(const r of p.eventDetails)if(r.status==='IDENTITY_CONFLICT'&&!r.own)blocked.add(side(p.gameId,r.recoveringTeam));}
 for(const year of [2024,2025]){const x=a[year],groups=new Map(),states={},rawSumCounts={},schoolCompare={},positiveRows={all:0,accepted:0,cross:0,recoveryOnlyExcluded:0};let games=0;
  for(const r of x.rows){const k=side(r.gameId,r.team),v=groups.get(k)??[];v.push(r);groups.set(k,v);if(own(r)&&count(r.stats[f])&&r.stats[f]>0)positiveRows.all++;}
  for(const g of x.games){const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':x.dir,raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),ts=sourceTeamStats(raw,g);if(ts)games++;
   for(const [t,o] of [[g.home,g.away],[g.away,g.home]]){const k=side(g.id,t),r=compare(g,t,groups.get(k)??[],schoolGames.get(k)??[],ts?.teams[o]?.['Team fumbles lost'],teamOnly.get(k)??0,blocked.has(k));bump(states,r.status);if(r.rawSum!==undefined)bump(rawSumCounts,r.rawSum===r.budget?'EXACT':r.rawSum>r.budget?'ABOVE':'BELOW');if(r.schoolRows)bump(schoolCompare,r.schoolComplete?'POSITIVE_SET_CROSS_SOURCE_EXACT':r.status==='CROSS_SOURCE_PLAYER_CONFLICT'?'CONFLICT':'PARTIAL');
    all.push(...r.proofs);positiveRows.accepted+=r.proofs.filter(p=>p.value>0).length;positiveRows.recoveryOnlyExcluded+=r.recoveryOnlyPositiveExcluded??0;if(r.schoolComplete){cross.push(...r.proofs);positiveRows.cross+=r.proofs.filter(p=>p.value>0).length;}
    const {proofs,...d}=r;sideReports.push({gameId:g.id,date:g.date,team:t,...d,proofRows:proofs.length});}}
  result.push({year,archiveGames:x.games.length,teamStatGames:games,statuses:states,rawSumCounts,schoolComparison:schoolCompare,positiveRows});}
 return {result,all,cross,sideReports};}
function bench(a,proofs){const cases=[2024,2025].map(y=>buildCases('NCAAF',{rows:overlay(a[y].rows,proofs.filter(r=>r.date.startsWith(String(y))))}).cases.filter(r=>r.stat===f));const byYear=cases.map((c,i)=>({year:2024+i,cases:c.length,positiveCases:c.filter(r=>r.actual>0).length,games:new Set(c.map(r=>r.game)).size,players:new Set(c.map(r=>r.playerKey)).size}));return {label:'OPPONENT_RECOVERY_SHADOW_ONLY',proofRows:proofs.length,positiveProofRows:proofs.filter(r=>r.value>0).length,byYear,transfer:evaluate([...cases[0].map(r=>({...r,phase:'CALIBRATION'})),...cases[1].map(r=>({...r,phase:'HOLDOUT'}))]),rareEvent:diagnostic(...cases)};}
function run(){const a=loadAll(),pilot=read('recovery-definition-pilot-v1'),books=read('gamebook-expansion-v19'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2');if(pilot.games!==6||pilot.opponentCompleteSides!==11||pilot.opponentCompleteSidesMatchingArchive!==11||pilot.canonicalScopesChanged!==0||books.candidateRows.length!==5354)throw Error('PILOT_OR_CACHE_SCOPE');
 const s=stage(a,[...books.candidateRows,...b1.newCandidates,...b2.newCandidates],pilot),report={contract:'ncaaf-opponent-recovery-shadow-v1',results:s.result,benchmarks:{archiveBudget:bench(a,s.all),schoolCorroboratedBudget:bench(a,s.cross)},sourceRequests:0,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,projection_enabled:false,calibrationVerified:false,marketLineVerified:false,limitations:['Distinct opponent-only shadow hypothesis; the public canonical statistic is not redefined.','Team-loss exhaustion is conditional on a provider-semantic hypothesis and outcome-dependent observed participation, not a representative sample.','Known team touchbacks and identity conflicts are handled only where exact pilot evidence exists.','Missing values are never zero outside an exhausted budget. Same-season five-prior history and frozen coverage gates remain unchanged.','No verified snap denominator or independent prospective evaluation.']};fs.writeFileSync('.ncaaf-school-evidence/opponent-recovery-shadow-v1.json',JSON.stringify({report,sideReports:s.sideReports,proofs:s.all,corroboratedProofs:s.cross}));console.log('NCAAF_OPPONENT_RECOVERY_SHADOW_V1',JSON.stringify(report));}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={compare};
