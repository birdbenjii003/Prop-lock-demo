'use strict';
// Full-recovery upper-bound shadow. School opponent recoveries and explicit
// own-recovery events are disjoint witnesses; no production outcome writes.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {extend}=require('./prop-lock-ncaaf-participant-shadow-v3.cjs');
const {plays}=require('./prop-lock-ncaaf-turnover-identity-v2.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const {handler}=require('./prop-lock-ncaaf-turnover-final-gap-plan-v1.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),count=x=>Number.isSafeInteger(x)&&x>=0,own=(r,f)=>Object.hasOwn(r.stats,f),f='Fumbles Recovered';
function ownEvents(g,events,candidates){
 const seen=new Map(),dups=new Set(),by=new Map(),out=[],reasons={};const bump=k=>reasons[k]=(reasons[k]??0)+1;
 for(const e of events){const k=JSON.stringify([e.id.slice(0,-2),e.text,e.type]),n=seen.get(k);if(n){dups.add(n);dups.add(e.id);}else seen.set(k,e.id);}
 for(const c of candidates){if(c.gameId!==g.id||!['fumbler','recoverer','interception','opposing_recovery_pair'].includes(c.role)||![g.home,g.away].includes(c.team)||!/^\d+$/.test(c.playerId))throw Error('CANDIDATE_IDENTITY');const a=by.get(c.playId)??{};if(a[c.role])throw Error('DUPLICATE_EVENT_ROLE');a[c.role]=c;by.set(c.playId,a);}
 for(const e of events){
  const a=by.get(e.id);if(!a?.fumbler||!a?.recoverer)continue;
  if(a.fumbler.team!==a.recoverer.team)continue;
  if(e.conflict||dups.has(e.id)||a.interception||a.opposing_recovery_pair||/\b(no play|overturned|nullified|reversed|incomplete|penalty|review|lateral|pass complete to)\b/i.test(e.text)||!/\brecovered\s+by\b/i.test(e.text)||!/^(?:Fumble Recovery \(Own\))$/i.test(e.type)||[...e.text.matchAll(/\bfumbl(?:e|ed|es)\b/gi)].length!==1){bump('AMBIGUOUS_OWN_RECOVERY');continue;}
  out.push({gameId:g.id,playId:e.id,team:a.recoverer.team,playerKey:'ncaaf:espn:'+a.recoverer.playerId,fumblerKey:'ncaaf:espn:'+a.fumbler.playerId});
 }
 return {out,reasons};
}
function teamProof(g,team,rows,totals,school,events,participants,allowEvents){
 const opp=team===g.home?g.away:g.home,t=totals[team],o=totals[opp],rs=rows.filter(r=>r.team===team),sc=school.filter(r=>r.team===team),ev=allowEvents?events.filter(r=>r.team===team):[];
 if(![t?.fumbles,t?.lost,o?.lost].every(count)||t.lost>t.fumbles)return {status:'TEAM_FUMBLE_TOTAL_INVALID',proofs:[]};
 const max=t.fumbles-t.lost+o.lost,def=new Map(),ownCount=new Map(),box=new Map(),all=new Set(),seen=new Set(),by=new Map(rs.map(r=>[r.playerKey,r]));
 if(by.size!==rs.length)return {status:'DUPLICATE_PLAYER',proofs:[]};
 for(const c of sc){if(c.gameId!==g.id||c.date!==g.date||!count(c.defensiveRecoveries)||def.has(c.playerKey)||!by.has(c.playerKey))return {status:'SCHOOL_IDENTITY_CONFLICT',proofs:[]};def.set(c.playerKey,c.defensiveRecoveries);all.add(c.playerKey);}
 const defTotal=[...def.values()].reduce((n,v)=>n+v,0);
 if(defTotal>o.lost)return {status:'OPPONENT_BUDGET_CONFLICT',proofs:[]};
 for(const c of ev){if(c.gameId!==g.id||seen.has(c.playId))return {status:'EVENT_IDENTITY_CONFLICT',proofs:[]};seen.add(c.playId);ownCount.set(c.playerKey,(ownCount.get(c.playerKey)??0)+1);all.add(c.playerKey);}
 if(ev.length>t.fumbles-t.lost)return {status:'OWN_BUDGET_CONFLICT',proofs:[]};
 for(const r of rs)if(own(r,f)){if(!count(r.stats[f]))return {status:'BOX_INVALID',proofs:[]};box.set(r.playerKey,r.stats[f]);all.add(r.playerKey);}
 const lower=new Map();
 for(const k of all){const separate=(def.get(k)??0)+(ownCount.get(k)??0),b=box.get(k);
  // A conflict with a source's explicitly reported full-recovery count
  // cannot be silently repaired by adding events to it.
  if(b!==undefined&&b<separate)return {status:'BOX_VS_EVENT_OR_SCHOOL_CONFLICT',proofs:[]};
  lower.set(k,Math.max(b??0,separate));
 }
 const sum=[...lower.values()].reduce((n,v)=>n+v,0);
 if(sum!==max)return {status:sum>max?'PLAYER_LOWER_BOUND_EXCEEDS_CAP':'UNEXHAUSTED_RECOVERY_CAP',proofs:[],max,sum,defTotal,ownWitnesses:ev.length};
 const proofs=rs.filter(r=>played(r)||participants.has(key(r))).map(r=>{const v=lower.get(r.playerKey)??0;return {gameId:g.id,date:g.date,team,playerKey:r.playerKey,stat:f,value:v,proof:box.has(r.playerKey)?'EXPLICIT_BOX_CAP_EXHAUSTED':v>0?'DISJOINT_RECOVERY_WITNESS_CAP_EXHAUSTED':'RECOVERY_CAP_EXHAUSTED_ZERO_BOUND'};});
 return {status:'CAP_EXHAUSTED',proofs,max,sum,defTotal,ownWitnesses:ev.length};
}
function run(){
 const a=loadAll(),ids=read('school-roster-identity-probe-v2'),books=read('gamebook-expansion-v19'),prior=read('participation-gamebook-v2'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2'),tot=read('school-turnover-totals-v1'),last=read('final-fumble-books-v1'),events=read('turnover-identity-v2');
 if(ids.report.matchedReports!==102||tot.report.verified!==145||last.report.verified!==8||events.report.games!==102||events.candidates.length!==396||[tot.report,last.report,events.report].some(r=>r.verifiedOutcomesAdded!==0))throw Error('PRIOR_EVIDENCE_REQUIRED');
 const base=extend(books.candidateRows,ids.identityCandidates,prior.matches,new Set(ids.results.map(x=>x.gameId))),participants=new Set([...base.match,...b1.newMatches,...b2.newMatches].map(key)),school=[...books.candidateRows,...b1.newCandidates,...b2.newCandidates],scope=[...tot.reports,...last.reports];
 if(scope.length!==153||new Set(scope.map(r=>r.id)).size!==153)throw Error('GAME_SCOPE');
 const candidates=[],eventStates={},teamStates={},details=[],byMode={BOX_SCHOOL_ONLY:[],BOX_SCHOOL_AND_OWN_EVENT:[]};
 for(const s of scope){const {g,raw,rows}=archiveGame(a,s.id),ts=sourceTeamStats(raw,g);if(!ts||[g.home,g.away].some(t=>s.totals[t].lost!==ts.teams[t]['Team fumbles lost']))throw Error('RETAINED_TOTAL_CONFLICT');
  const ec=events.candidates.filter(r=>r.gameId===g.id),e=ownEvents(g,plays(raw),ec);candidates.push(...e.out);for(const [k,v] of Object.entries(e.reasons))eventStates[k]=(eventStates[k]??0)+v;
  const sc=school.filter(r=>r.gameId===g.id);
  for(const mode of Object.keys(byMode))for(const t of [g.home,g.away]){
   const r=teamProof(g,t,rows,s.totals,sc,e.out,participants,mode==='BOX_SCHOOL_AND_OWN_EVENT');byMode[mode].push(...r.proofs);const k=mode+'|'+r.status;teamStates[k]=(teamStates[k]??0)+1;details.push({gameId:g.id,date:g.date,team:t,mode,status:r.status,max:r.max??null,sum:r.sum??null,ownWitnesses:r.ownWitnesses??null,defTotal:r.defTotal??null,proofCount:r.proofs.length});
  }
 }
 const role=new Map([...a[2024].rows,...a[2025].rows].map(r=>[key(r),r])),results=[];
 for(const [mode,proofs] of Object.entries(byMode))for(const [cohort,select] of [['POSITIVE_ACTION_OR_SCHOOL_PARTICIPANT',()=>true],['SCHOOL_LISTED_PARTICIPANT',p=>participants.has(key(p))],['DEFENSIVE_ACTION_OR_BALL_HANDLER',p=>{const r=role.get(key(p));return handler(r)||r.categories.includes('defensive')&&played(r);}] ]){
  const picked=proofs.filter(select);
  const q=transfer(...[2024,2025].map(y=>({games:a[y].games,rows:overlay(a[y].rows,picked.filter(c=>c.date.startsWith(String(y))))})));
  results.push({mode,cohort,rows:picked.length,scopes:q.results.filter(r=>r.stat===f)});
 }
 const report={contract:'ncaaf-full-recovery-budget-v1',games:scope.length,ownExactEventCandidates:candidates.length,eventStates,teamStates,results,verifiedOutcomesAdded:0,sourceRequests:0,paidRequests:0,calibrationVerified:false,projection_enabled:false,limitations:['Upper bound: own fumbles not lost plus opponent fumbles lost; team/unassigned/out-of-bounds may make the bound unattainable.','Full count only when lower-bound player witnesses exhaust this cap. Exact own play candidates require same-team actor identities, one fumble, explicit own recovery type; ambiguous events are withheld.','Retrospective outcome-conditioned cohorts, no market grading or production prediction.']};
 fs.writeFileSync('.ncaaf-school-evidence/full-recovery-budget-v1.json',JSON.stringify({report,details,candidates,proofs:byMode}));console.log('NCAAF_FULL_RECOVERY_BUDGET',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={ownEvents,teamProof};
