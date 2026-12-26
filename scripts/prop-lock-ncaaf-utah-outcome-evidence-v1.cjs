'use strict';
// Independent school return tables + scoring, complete team budgets, verified school participation.
// Evidence only: do not manufacture normalized box-score rows or canonical outcomes.
const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs'),{buildCases}=require('./prop-lock-multisport-calibration.cjs'),m=require('./prop-lock-ncaaf-utah-season-matrix-v1.json'),manifest=require('./prop-lock-ncaaf-utah-outcome-evidence-v1.json');
const fields=['Defensive Interceptions','Interception Yards','Interception TDs','Fumbles','Fumbles Lost','Fumbles Recovered'],norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'',count=x=>Number.isSafeInteger(x)&&x>=0;
function prove(s,g,rows,proof,totals){
 const team=m.team,opp=g.home===team?g.away:g.home,rs=rows.filter(r=>r.team===team),by=new Map(rs.map(r=>[r.playerId,r])),active=proof.filter(p=>p.gameId===g.id);
 if(active.some(p=>p.date!==g.date)||new Set(active.map(p=>p.id)).size!==active.length)throw Error('PARTICIPANT_SCOPE');
 if(s.ints.length!==3||s.ints[0]!==totals[opp]?.['Team interceptions thrown']||!count(s.ints[0])||!Number.isSafeInteger(s.ints[1])||!count(s.ints[2])||s.ints[2]>s.ints[0]||s.ints.some((n,i)=>s.players.reduce((a,p)=>a+p[i+1],0)!==n))throw Error('INT_TOTAL_CONFLICT');
 const named=new Map();for(const [name,n,y,td] of s.players){
  if(!count(n)||n===0||!Number.isSafeInteger(y)||!count(td)||td>n)throw Error('INVALID_INT');
  const hits=active.filter(p=>norm(p.name)===norm(name)&&p.status==='SAME_GAME_EXACT_NORMALIZED');
  if(hits.length!==1||named.has(hits[0].id))throw Error('POSITIVE_INT_IDENTITY:'+g.id+':'+name);
  named.set(hits[0].id,[n,y,td]);
 }
 const proofs=[],withheld={},conflicts=[],bump=k=>withheld[k]=(withheld[k]??0)+1;
 const add=(p,stat,value,evidence)=>{const row=by.get(p.id);if(row&&Object.hasOwn(row.stats,stat)&&row.stats[stat]!==value){conflicts.push({playerId:p.id,stat,source:value,archive:row.stats[stat]});return;}
 proofs.push({gameId:g.id,team,date:g.date,playerKey:'ncaaf:espn:'+p.id,playerId:p.id,stat,value,evidence,source:s.url,role:p.role,identity:p.status,priorOnly:p.priorOnly??null,archiveRow:!!row});};
 // Check ALL normalized rows against complete school positive attribution before using any zero bound.
 for(const r of rs)for(const [i,stat] of fields.slice(0,3).entries()){const v=named.get(r.playerId)?.[i]??0;if(Object.hasOwn(r.stats,stat)&&r.stats[stat]!==v)throw Error('ARCHIVE_INT_CONFLICT:'+g.id+':'+r.playerId+':'+stat);}
 const ub=s.utahFumbles,ob=s.opponentFumbles,fumbleOk=!s.fumbleSourceConflict&&[ub,ob].every(v=>v.length===2&&v.every(count)&&v[1]<=v[0])&&ub[1]===totals[team]?.['Team fumbles lost']&&ob[1]===totals[opp]?.['Team fumbles lost'];
 for(const p of active){
  // Complete school positive list + participation yields exact count/yard/TD zeros;
  // no box row is invented for a stable season identity.
  const v=named.get(p.id)??[0,0,0];
  for(const [i,stat] of fields.slice(0,3).entries())add(p,stat,v[i],v[i]!==0||named.has(p.id)?'SCHOOL_INDIVIDUAL_RETURN_AND_SCORING':'SCHOOL_COMPLETE_POSITIVE_BUDGET_ZERO');
  for(const [i,stat] of fields.slice(3).entries()){
   if(fumbleOk&&(i===0?ub[0]===0:i===1?ub[1]===0:ub[0]-ub[1]+ob[1]===0))add(p,stat,0,'SCHOOL_TEAM_ZERO_BOUND');else bump(stat+'|'+(fumbleOk?'INDIVIDUAL_ATTRIBUTION_REQUIRED':'TEAM_SOURCE_CONFLICT'));
  }
 }
 return {proofs,withheld,conflicts,positiveInterceptors:named.size,fumbleOk};
}
function run(){
 const a=loadAll(),cached=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/utah-season-identity-v2.json','utf8')),prior=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/utah-season-matrix-v1.json','utf8')).report;
 if(cached.report.uniqueParticipationProofs!==492||cached.report.allDefenseStarterProofs!==121||manifest.length!==11||new Set(manifest.map(s=>s.gameId)).size!==11)throw Error('PILOT_BASELINE');
 const out=[],detail=[];for(const s of manifest){
  const {g,raw,rows}=archiveGame(a,s.gameId),ref=prior.results.find(r=>r.gameId===g.id);
  if(!ref||!ref.teamInterceptionTotals.sourceTotalsMatch||s.ints[0]!==ref.teamInterceptionTotals.sourceCount||s.ints[1]!==ref.teamInterceptionTotals.sourceYards)throw Error('SOURCE_SCHEDULE_OR_TOTAL_CONFLICT');
  const q=prove(s,g,rows,cached.proof,sourceTeamStats(raw,g).teams);out.push(...q.proofs);detail.push({gameId:g.id,positiveInterceptors:q.positiveInterceptors,fumbleTeamTotalPassed:q.fumbleOk,withheld:q.withheld,conflicts:q.conflicts,rows:q.proofs.length});
 }
 const summary=fields.map(stat=>{const p=out.filter(x=>x.stat===stat),roles=p.filter(x=>x.role==='DEFENSE_STARTER');return {stat,sourceRows:p.length,archiveRows:p.filter(x=>x.archiveRow).length,missingArchiveRows:p.filter(x=>!x.archiveRow).length,games:new Set(p.map(x=>x.gameId)).size,nonzero:p.filter(x=>x.value!==0).length,defenseStarterRows:roles.length,defenseStarterGames:new Set(roles.map(x=>x.gameId)).size,strictSameGameIdentity:p.filter(x=>x.identity==='SAME_GAME_EXACT_NORMALIZED').length};});
 // Actual strictly earlier five-observation replay, no retrospective identity backfill,
 // no fabricated row or unknown usage. Source-based cases are diagnostic only.
 const p=out.filter(x=>x.role==='DEFENSE_STARTER'&&x.archiveRow&&x.identity==='SAME_GAME_EXACT_NORMALIZED'),index=new Map(),key=x=>JSON.stringify([x.gameId,x.playerKey]);for(const x of p){const k=key(x),r=index.get(k)??{};r[x.stat]=x.value;index.set(k,r);}
 const rs=a[2025].rows.filter(r=>index.has(key(r))).map(r=>({...r,stats:{...index.get(key(r))}})),cases=buildCases('NCAAF',{rows:rs}).cases.filter(r=>fields.includes(r.stat));
 const report={contract:'ncaaf-utah-outcome-evidence-v1',games:manifest.length,summary,detail,replay:fields.map(stat=>{const c=cases.filter(r=>r.stat===stat);return {stat,cases:c.length,games:new Set(c.map(r=>r.game)).size,players:new Set(c.map(r=>r.playerKey)).size,nonzero:c.filter(r=>r.actual!==0).length,usagePaired:c.filter(r=>r.usage!==null).length};}),canonicalScopesChanged:0,verifiedOutcomesAdded:0,paidRequests:0,projection_enabled:false,calibrationVerified:false,limitations:['School box score returns and scoring summary explicitly attribute all positives; zeros are logical team-complete bounds, not provider-reported zeros.','Fumble fields only if source team bound is zero; nonzero games require individual full-event source. UCLA play-by-play and team totals conflict, withheld.','Stable season ID and missing raw box records retained as independent evidence, excluded from strict replay. No source-confirmed defensive snap counts.']};
 fs.writeFileSync('.ncaaf-school-evidence/utah-outcome-evidence-v1.json',JSON.stringify({report,proofs:out}));console.log('NCAAF_UTAH_OUTCOME_EVIDENCE_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={prove};
