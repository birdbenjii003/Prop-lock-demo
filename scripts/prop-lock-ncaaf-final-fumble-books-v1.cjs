'use strict';
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {resolve,prove,overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {handler}=require('./prop-lock-ncaaf-turnover-final-gap-plan-v1.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const manifest=require('./prop-lock-ncaaf-final-fumble-books-v1.json'),read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
function scope(a){
 const p=read('turnover-final-gap-plan-v1'),prior=read('school-turnover-totals-v1'),allowed=new Set(p.plan.selected.map(x=>x.gameId)),already=new Set(prior.reports.map(x=>x.id));
 if(manifest.length!==9||new Set(manifest.map(r=>r.gameId)).size!==9||p.plan.baselineEligibleGames!==26||p.verifiedOutcomesAdded!==0||prior.report.verified!==145)throw Error('PRIOR_SCOPE');
 for(const s of manifest){if(!allowed.has(s.gameId)||already.has(s.gameId)||new URL(s.url).protocol!=='https:')throw Error('MANIFEST_SCOPE');const {g,raw}=archiveGame(a,s.gameId);if(g.date!==s.date||![g.home,g.away].every(t=>Object.values(s.teams).includes(t))||Object.entries(s.teams).some(([n,t])=>Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t)?.score)!==s.scores[n]))throw Error('GAME_IDENTITY');}
 return manifest;
}
function audit(a,m,input){
 const prev=read('school-turnover-totals-v1'),budget=read('turnover-budget-shadow-v1');
 if(input.length!==m.length||new Set(input.map(x=>x.gameId)).size!==m.length)throw Error('RESULT_SCOPE');
 const added=[],failures=[],reports=[];
 for(const s of m){const x=input.find(r=>r.gameId===s.gameId);if(!x)throw Error('RESULT_MISSING');if(x.error){failures.push({id:s.gameId,reason:x.error});continue;}
  try{const {g,raw,rows}=archiveGame(a,s.gameId),ts=sourceTeamStats(raw,g);if(!ts)throw Error('TEAM_STATS_MISSING');const totals=resolve(g,raw,ts.teams,x),q=prove(g,rows,totals,new Set(),[]),fumbles=q.out.filter(r=>r.stat==='Fumbles');
   const lists={};if(x.fumbleList)for(const t of [g.home,g.away]){const list=x.fumbleList[t];if(Array.isArray(list)&&list.reduce((n,r)=>n+r.fumbles,0)===totals[t].fumbles&&list.reduce((n,r)=>n+r.lost,0)===totals[t].lost)lists[t]=list;}
   added.push(...fumbles);reports.push({id:g.id,totals,added:fumbles.length,reconciledIndividualLists:Object.keys(lists).length,lists,withheldList:x.fumbleListWithheld??null,status:q.status});
  }catch(e){failures.push({id:s.gameId,reason:e.message});}
 }
 const f=[...prev.proofs.filter(r=>r.stat==='Fumbles'),...added],handlers=new Set([...a[2024].rows,...a[2025].rows].filter(handler).map(key));
 const evaluate=proofs=>transfer(...[2024,2025].map(y=>({games:a[y].games,rows:overlay(a[y].rows,proofs.filter(c=>c.date.startsWith(String(y))))}))).results.filter(r=>['Fumbles','Fumbles Lost'].includes(r.stat));
 const broad=evaluate(f),ball=evaluate([...f.filter(r=>handlers.has(key(r))),...budget.proofs.filter(r=>r.stat==='Fumbles Lost'&&handlers.has(key(r)))]);
 const report={contract:'ncaaf-final-fumble-books-v1',requests:m.length,verified:reports.length,failures,addedProofs:added.length,reconciledIndividualTeamLists:reports.reduce((n,r)=>n+r.reconciledIndividualLists,0),broad,ballHandler:ball,verifiedOutcomesAdded:0,paidRequests:0,calibrationVerified:false,projection_enabled:false,limitations:['Independent school totals and box count exhaustion, not canonical observations.','Individual list data retained only if reconciled; no fuzzy player identity attribution.','No all-fumble-recovery claim or prospective validation.']};
 return {report,reports,proofs:added};
}
if(require.main===module)try{const a=loadAll(),m=scope(a);if(process.argv[2]==='plan')fs.writeFileSync(process.argv[3],JSON.stringify(m));else if(process.argv[2]==='audit'){const q=audit(a,m,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));fs.writeFileSync('.ncaaf-school-evidence/final-fumble-books-v1.json',JSON.stringify(q));console.log('NCAAF_FINAL_FUMBLE_BOOKS',JSON.stringify(q.report));}else throw Error('UNKNOWN_COMMAND');}catch(e){console.error(e.message);process.exitCode=1;}
