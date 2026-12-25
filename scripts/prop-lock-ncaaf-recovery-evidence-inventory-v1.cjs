'use strict';
// Read-only diagnostic of retained source quality and reasons evidence does not become cases.
const fs=require('node:fs'),path=require('node:path');
const {loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {buildCases,normalize}=require('./prop-lock-multisport-calibration.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),stat='Fumbles Recovered';
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),caseKey=r=>JSON.stringify([r.game??r.gameId,r.playerKey]),own=r=>Object.hasOwn(r.stats,stat);
const count=x=>Number.isSafeInteger(x)&&x>=0,day=d=>Date.parse(d)/86400000;
const bump=(m,k,n=1)=>m[k]=(m[k]??0)+n;
function rawInventory(raw){
 const plays=[...(Array.isArray(raw.plays)?raw.plays:[]),...(Array.isArray(raw.drives?.previous)?raw.drives.previous:[]).flatMap(d=>Array.isArray(d.plays)?d.plays:[])],by=new Map(),conflicts=new Set();
 for(const p of plays){if(typeof p.id!=='string'||!p.id||typeof p.text!=='string')continue;const old=by.get(p.id);if(old&&(old.text!==p.text||old.type?.text!==p.type?.text))conflicts.add(p.id);else if(!old||(!old.participants?.length&&p.participants?.length))by.set(p.id,p);}
 const out={plays:by.size,fumbleMentions:0,recoveryText:0,fumbleWithStructuredAthlete:0,structuredRecovererRole:0,conflictingFumblePlays:0,ambiguousFumbleText:0},roles={};
 for(const p of by.values()){if(!/\bfumbl(?:e|ed|es)\b/i.test(p.text+' '+(p.type?.text??'')))continue;out.fumbleMentions++;if(conflicts.has(p.id))out.conflictingFumblePlays++;if(/\brecover(?:ed|s|y)\b/i.test(p.text))out.recoveryText++;if(/\b(no play|overturned|nullified|reversed|penalty|review)\b/i.test(p.text))out.ambiguousFumbleText++;
  const ps=Array.isArray(p.participants)?p.participants.filter(x=>/^\d+$/.test(String(x.athlete?.id??''))):[];
  if(ps.length)out.fumbleWithStructuredAthlete++;
  let found=false;for(const v of ps){const role=typeof v.type==='string'?v.type:typeof v.type?.text==='string'?v.type.text:typeof v.role==='string'?v.role:'UNSPECIFIED';bump(roles,role);if(/recover/i.test(role))found=true;}if(found)out.structuredRecovererRole++;
 }
 return {...out,roles};
}
function auditCases(rows,proofs){const over=overlay(rows,proofs),built=buildCases('NCAAF',{rows:over}),cases=built.cases.filter(x=>x.stat===stat),normalized=normalize('NCAAF',{rows:over}).rows.filter(r=>r.stat===stat),ids=new Set(cases.map(caseKey)),normIds=new Set(normalized.map(caseKey)),groups=new Map();
 for(const r of normalized){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}for(const a of groups.values())a.sort((x,y)=>x.period-y.period);
 const positive=proofs.filter(p=>p.value>0),reasons={},positiveByProof={};
 for(const p of positive){bump(positiveByProof,p.proof??'UNKNOWN');if(ids.has(caseKey(p))){bump(reasons,'IN_BENCHMARK');continue;}if(!normIds.has(caseKey(p))){bump(reasons,'NOT_NORMALIZED');continue;}const t=day(p.date);if(t<built.split.calibration){bump(reasons,'BEFORE_EVALUATION_WINDOW');continue;}
  let history=0,last=t;const g=groups.get(p.playerKey)??[];for(const r of g.filter(r=>r.period<t).reverse()){if(r.team!==p.team||last-r.period>45)break;history++;last=r.period;if(history>=5)break;}bump(reasons,history<5?'FEWER_THAN_FIVE_PRIOR_PROOFS':'OTHER_CHRONOLOGY_GUARD');
 }
 const ps=new Set(proofs.map(key)),positiveKeys=new Set(positive.map(key)),explicit=rows.filter(r=>own(r)&&count(r.stats[stat])),rawPos=explicit.filter(r=>r.stats[stat]>0),proofTypes={};for(const p of proofs)bump(proofTypes,p.proof??'UNKNOWN');
 const active=rows.filter(played),proofActive=active.filter(r=>ps.has(key(r))).length;
 return {archivedPlayerRows:rows.length,positiveActionRows:active.length,positiveActionWithProof:proofActive,positiveActionWithoutProof:active.length-proofActive,playerRowsWithRecordedSnaps:rows.filter(r=>count(r.snaps)).length,explicitBoxRows:explicit.length,explicitBoxPositiveRows:rawPos.length,explicitBoxZeroRows:explicit.length-rawPos.length,explicitBoxPositiveNotInProof:rawPos.filter(r=>!positiveKeys.has(key(r))).length,proofRows:proofs.length,proofPositiveRows:positive.length,proofZeroRows:proofs.length-positive.length,proofTypes,positiveByProof,positiveProofDisposition:reasons,benchmarkCases:cases.length,benchmarkPositiveCases:cases.filter(x=>x.actual>0).length,benchmarkGames:new Set(cases.map(x=>x.game)).size,cutoff:built.split.calibration};
}
function run(){const a=loadAll(),q=read('full-recovery-budget-v1'),target=read('recovery-target-totals-v1'),versions=Array.from({length:7},(_,i)=>read('recovery-season-notes-v'+(i+1))),rare=read('recovery-rare-event-v1'),participation=read('participation-gamebook-v2'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2'),expected=[512,154,1442,2578,2151,5162,1183];
 if(q.report.games!==153||target.added.length!==421||versions.some((v,i)=>v.added.length!==expected[i]||v.report.verifiedOutcomesAdded!==0)||rare.canonicalScopesChanged!==0)throw Error('FROZEN_SCOPE');
 const results=[],base=q.proofs.BOX_SCHOOL_AND_OWN_EVENT,proofs=[...base,...target.added,...versions.flatMap(v=>v.added)];if(new Set(proofs.map(key)).size!==proofs.length)throw Error('DUPLICATE_PROOFS');
 const participants=[...(participation.matches??[]),...(b1.newMatches??[]),...(b2.newMatches??[])],statuses=new Map();for(const d of q.details.filter(d=>d.mode==='BOX_SCHOOL_AND_OWN_EVENT'))statuses.set(d.gameId+'|'+d.team,d.status);
 for(const v of versions)for(const d of v.report.diagnostics)if(d.id&&d.team&&d.status!=='PRIOR_GAME_NOT_REOPENED')statuses.set(d.id+'|'+d.team,d.status);
 for(const year of [2024,2025]){const x=a[year],p=proofs.filter(r=>r.date.startsWith(String(year))),inventory=auditCases(x.rows,p),frozen=rare.results.find(r=>r.mode==='BOX_SCHOOL_AND_OWN_EVENT')[year===2024?'training':'evaluation'];if(inventory.benchmarkCases!==frozen.cases||inventory.benchmarkPositiveCases!==frozen.positiveCases)throw Error('BENCHMARK_DRIFT');
 const pSides=new Set(p.map(r=>r.gameId+'|'+r.team)),gamesWithProof=new Set(p.map(r=>r.gameId)),rawTotals={},roleCounts={},sides={},participationGames=new Set(participants.filter(r=>r.date?.startsWith(String(year))).map(r=>r.gameId));let gamesWithPlays=0,gamesWithFumbleText=0;
 for(const g of x.games){const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':x.dir,raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),i=rawInventory(raw);if(i.plays)gamesWithPlays++;if(i.fumbleMentions)gamesWithFumbleText++;for(const [k,v] of Object.entries(i))if(k!=='roles')bump(rawTotals,k,v);for(const [k,v] of Object.entries(i.roles))bump(roleCounts,k,v);for(const t of [g.home,g.away]){const k=g.id+'|'+t;bump(sides,statuses.get(k)??(pSides.has(k)?'PROOF_FROM_OTHER_RETAINED_STAGE':'NO_RECORDED_CAP_DIAGNOSTIC'));}}
 results.push({year,archiveGames:x.games.length,archiveTeamSides:x.games.length*2,gamesWithProof:gamesWithProof.size,teamSidesWithProof:pSides.size,teamSidesWithoutProof:x.games.length*2-pSides.size,knownParticipationMatchGames:participationGames.size,knownParticipationMatchRows:participants.filter(r=>r.date?.startsWith(String(year))).length,sideDiagnosticStates:sides,gamesWithPlays,gamesWithFumbleText,rawPlaySignals:rawTotals,structuredParticipantRoleLabels:roleCounts,...inventory});}
 const report={contract:'ncaaf-recovery-evidence-inventory-v1',results,sourceRequests:0,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,projection_enabled:false,calibrationVerified:false,limitations:['Raw text mentions and role labels are source availability signals, not validated event counts.','Positive actions exclude players with no visible action; match games are not complete participation lists.','No inferred zeros, additional source requests or changes to existing selection.','Side diagnostic states summarize available audited stages, not proof of absent source data.']};fs.writeFileSync('.ncaaf-school-evidence/recovery-evidence-inventory-v1.json',JSON.stringify(report));console.log('NCAAF_RECOVERY_EVIDENCE_INVENTORY_V1',JSON.stringify(report));}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={rawInventory,auditCases};
