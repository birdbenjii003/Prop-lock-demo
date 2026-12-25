'use strict';
// Diagnose individual exclusions and possible offline repairs. Candidates are not added to the benchmark.
const fs=require('node:fs'),path=require('node:path');
const {loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {teamProof,ownEvents}=require('./prop-lock-ncaaf-full-recovery-budget-v1.cjs');
const {plays}=require('./prop-lock-ncaaf-turnover-identity-v2.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const {validateSource,reconcile}=require('./prop-lock-ncaaf-recovery-season-notes-v7.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),f='Fumbles Recovered',key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),side=(g,t)=>g+'|'+t,count=x=>Number.isSafeInteger(x)&&x>=0,bump=(m,k)=>m[k]=(m[k]??0)+1;
function addTotal(map,conflicts,k,v){if(!count(v?.fumbles)||!count(v?.lost)||v.lost>v.fumbles)return;const old=map.get(k);if(old&&(old.fumbles!==v.fumbles||old.lost!==v.lost)){conflicts.add(k);return;}map.set(k,{fumbles:v.fumbles,lost:v.lost});}
function directCandidate(r,school,events,totals){
 const own=totals?.own,opp=totals?.opp;if(!own||!opp||!count(own.fumbles)||!count(own.lost)||!count(opp.lost)||own.lost>own.fumbles)return 'MISSING_RECONCILED_TEAM_TOTALS';
 const sc=school.filter(c=>c.team===r.team&&c.playerKey===r.playerKey);if(sc.length!==1||!count(sc[0].defensiveRecoveries))return sc.length>1?'SCHOOL_PLAYER_IDENTITY_CONFLICT':'NO_EXACT_SCHOOL_PLAYER_RECOVERY_ROW';
 const ownCap=own.fumbles-own.lost,ev=events.filter(e=>e.team===r.team);
 if(ev.length!==ownCap)return 'OWN_RECOVERIES_NOT_FULLY_ACCOUNTED_FOR';
 const defensive=sc[0].defensiveRecoveries;if(defensive>opp.lost)return 'SCHOOL_RECOVERY_EXCEEDS_OPPONENT_LOSSES';
 const v=defensive+ev.filter(e=>e.playerKey===r.playerKey).length;
 return v===r.stats[f]?'INDIVIDUAL_CROSS_SOURCE_AGREEMENT':'INDIVIDUAL_SOURCE_VALUE_CONFLICT';
}
function classify(r,status,repaired){if(repaired)return 'OFFLINE_CAP_RETRY_CANDIDATE';if(status==='CAP_EXHAUSTED'&&!played(r))return 'RECOVERY_ONLY_PARTICIPATION_FILTER';if(status==='CAP_EXHAUSTED')return 'CAP_EXHAUSTED_BUT_ROW_NOT_ACCEPTED';if(status==='UNEXHAUSTED_RECOVERY_CAP')return 'TEAM_CAP_NOT_EXHAUSTED';return status;}
function run(){
 const a=loadAll(),q=read('full-recovery-budget-v1'),target=read('recovery-target-totals-v1'),versions=Array.from({length:7},(_,i)=>read('recovery-season-notes-v'+(i+1))),inv=read('recovery-evidence-inventory-v1'),school0=read('school-turnover-totals-v1'),last=read('final-fumble-books-v1'),books=read('gamebook-expansion-v19'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2'),eventCache=read('turnover-identity-v2');
 if(inv.canonicalScopesChanged!==0||q.report.games!==153||target.added.length!==421||versions.some((v,i)=>v.added.length!==[512,154,1442,2578,2151,5162,1183][i]))throw Error('FROZEN_SCOPE');
 const proofs=[...q.proofs.BOX_SCHOOL_AND_OWN_EVENT,...target.added,...versions.flatMap(v=>v.added)],pKeys=new Set(proofs.filter(r=>r.value>0).map(key));const school=[...books.candidateRows,...b1.newCandidates,...b2.newCandidates],group=(rows,fn)=>{const m=new Map();for(const r of rows){const k=fn(r),g=m.get(k)??[];g.push(r);m.set(k,g);}return m;},schoolByGame=group(school,r=>r.gameId),eventsByGame=group(eventCache.candidates,r=>r.gameId);
 const old=new Map(),conflicts=new Set(),historical=new Map();for(const r of [...school0.reports,...last.reports])for(const [t,v] of Object.entries(r.totals))addTotal(old,conflicts,side(r.id,t),v);
 for(const r of require('./prop-lock-ncaaf-recovery-target-totals-v1.json'))for(const [t,v] of Object.entries(r.teams))addTotal(old,conflicts,side(r.gameId,t),v);
 for(const r of q.details.filter(x=>x.mode==='BOX_SCHOOL_AND_OWN_EVENT'))historical.set(side(r.gameId,r.team),r.status);
 for(const r of target.report.details)historical.set(side(r.id,r.team),r.status);
 for(const v of versions)for(const r of v.report.diagnostics)if(r.id&&r.team&&r.status!=='PRIOR_GAME_NOT_REOPENED')historical.set(side(r.id,r.team),r.status);
 const manifests=Array.from({length:7},(_,i)=>require('./prop-lock-ncaaf-recovery-season-notes-v'+(i+1)+'.json')).flat(),byDate=group(manifests.flatMap(s=>{const valid=validateSource(s).valid;return s.games.filter(r=>!s.followingCalendarYearDates?.includes(r[0])).map(r=>({s,r,valid,date:s.year+'-'+r[0]}));}),r=>r.date);
 const results=[],all=[];
 for(const year of [2024,2025]){
 const x=a[year],rowsByGame=group(x.rows,r=>r.gameId),excluded=x.rows.filter(r=>count(r.stats[f])&&r.stats[f]>0&&!pKeys.has(key(r))),byGame=group(excluded,r=>r.gameId),reasons={},direct={},historic={},sourceStates={},possibleActions={},repairPlayers=new Set(),repairGames=new Set(),crossPlayers=new Set(),crossGames=new Set();
 if(excluded.length!==inv.results.find(r=>r.year===year).explicitBoxPositiveNotInProof)throw Error('EXCLUSION_COUNT_DRIFT');
 for(const g of x.games){const missing=byGame.get(g.id);if(!missing)continue;const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':x.dir,raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),ts=sourceTeamStats(raw,g),rs=rowsByGame.get(g.id)??[];
  for(const {s,r,valid} of byDate.get(g.date)??[])if([g.home,g.away].includes(s.team)){try{const z=reconcile(s,r,g,raw,ts);for(const [i,t] of [s.team,z.other].entries())if(valid[i])addTotal(old,conflicts,side(g.id,t),z.totals[t]);}catch{}}
  const sc=schoolByGame.get(g.id)??[],ev=ownEvents(g,plays(raw),eventsByGame.get(g.id)??[]).out,retries=new Map();for(const r of missing){const t=r.team,o=t===g.home?g.away:g.home,k=side(g.id,t),ok=side(g.id,o),own=old.get(k),oppLost=ts?.teams[o]?.['Team fumbles lost'],ownLost=ts?.teams[t]?.['Team fumbles lost'],opp={lost:oppLost},history=historical.get(k)??'NO_PREVIOUS_CAP_AUDIT';bump(historic,history);
   let status,individual='NOT_TESTED',repair=false;
   if(conflicts.has(k)||conflicts.has(ok))status='TEAM_SOURCE_CONFLICT';
   else if(!own)status='MISSING_VALIDATED_OWN_TEAM_FUMBLE_TOTAL';
   else if(!count(oppLost)||own.lost!==ownLost||old.has(ok)&&old.get(ok).lost!==oppLost)status='TEAM_LOSS_IDENTITY_CONFLICT';
   else {if(!retries.has(t)){try{retries.set(t,teamProof(g,t,rs,{[t]:own,[o]:opp},sc,ev,new Set(),true));}catch{retries.set(t,{status:'RETRY_EVIDENCE_CONFLICT',proofs:[]});}}const rr=retries.get(t);status=rr.status;repair=rr.proofs.some(p=>key(p)===key(r)&&p.value===r.stats[f]);individual=directCandidate(r,sc,ev,{own,opp});}
   const source=own?'OWN_TOTAL_AVAILABLE':'OWN_TOTAL_MISSING';bump(sourceStates,source);const why=classify(r,status,repair);bump(reasons,why);bump(direct,individual);
   let action=why==='OFFLINE_CAP_RETRY_CANDIDATE'?'REVIEW_OFFLINE_RETRY':individual==='INDIVIDUAL_CROSS_SOURCE_AGREEMENT'?'REVIEW_INDIVIDUAL_EXACT_COUNT':why==='MISSING_VALIDATED_OWN_TEAM_FUMBLE_TOTAL'?'CHECK_OFFICIAL_TEAM_TOTAL':why==='RECOVERY_ONLY_PARTICIPATION_FILTER'?'REVIEW_PARTICIPATION_RULE':why.includes('CONFLICT')?'RECONCILE_CONFLICT':why==='TEAM_CAP_NOT_EXHAUSTED'?'CHECK_UNASSIGNED_OWN_OR_OPPONENT_RECOVERIES':'INVESTIGATE_OTHER_GATE';bump(possibleActions,action);
   if(repair){repairPlayers.add(r.playerKey);repairGames.add(g.id);}if(individual==='INDIVIDUAL_CROSS_SOURCE_AGREEMENT'){crossPlayers.add(r.playerKey);crossGames.add(g.id);}
   all.push({year,gameId:g.id,date:g.date,team:t,playerKey:r.playerKey,reportedValue:r.stats[f],priorStatus:history,rootReason:why,individualCheck:individual,action});
  }
 }
 results.push({year,excludedPositiveRows:excluded.length,affectedGames:byGame.size,previousStatus:historic,rootReasons:reasons,individualEvidence:direct,sourceStates,possibleActions,offlineRetryPlayers:repairPlayers.size,offlineRetryGames:repairGames.size,individualCrossSourcePlayers:crossPlayers.size,individualCrossSourceGames:crossGames.size});
 }
 const report={contract:'ncaaf-recovery-exclusion-audit-v1',results,sourceRequests:0,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,projection_enabled:false,calibrationVerified:false,limitations:['Individual agreement candidates are not promoted: school opponent recovery and full player fumble recovery definitions must be reconciled.','An unexhausted upper bound may represent unassigned or out-of-bounds fumbles, not a missing player count.','The stored event identity audit covers only its prior scope; absent event evidence is not evidence of absence.','Existing source conflicts and row-specific participation rules remain withheld.']};fs.writeFileSync('.ncaaf-school-evidence/recovery-exclusion-audit-v1.json',JSON.stringify({report,details:all}));console.log('NCAAF_RECOVERY_EXCLUSION_AUDIT_V1',JSON.stringify(report));}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={directCandidate,addTotal,classify};
