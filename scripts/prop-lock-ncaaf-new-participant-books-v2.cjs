'use strict';
const fs=require('node:fs');
const {loadAll,plan,archiveGame,participation}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {extend}=require('./prop-lock-ncaaf-participant-shadow-v3.cjs');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs'),{candidates}=require('./prop-lock-ncaaf-gamebook-expansion.cjs'),{overlay}=require('./prop-lock-ncaaf-school-shadow-benchmark.cjs'),{transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const manifest=require('./prop-lock-ncaaf-new-participant-books-v2.json'),read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
function scope(a,books,targets){
 const before=read('new-participant-books-v1');if(before.report.contract!=='ncaaf-new-participant-books-v1'||before.report.reports.length!==14||before.report.addedExactParticipants!==544||before.report.verifiedOutcomesAdded!==0)throw Error('PRIOR_BATCH_REQUIRED');
 const existing=new Set([...plan(a,books).map(r=>r.gameId),...before.report.reports.map(r=>r.gameId)]),allowed=new Set(targets.years.flatMap(y=>y.selected.map(r=>r.gameId)));
 if(targets.contract!=='ncaaf-participant-target-plan-v1'||targets.verifiedOutcomesAdded!==0||manifest.length!==6||new Set(manifest.map(x=>x.gameId)).size!==6)throw Error('TARGET_SCOPE');
 for(const s of manifest){
  if(!allowed.has(s.gameId)||existing.has(s.gameId)||new URL(s.url).protocol!=='https:')throw Error('MANIFEST_TARGET_CONFLICT');
  const {g,raw}=archiveGame(a,s.gameId);if(s.date!==g.date||![g.home,g.away].every(t=>Object.values(s.teams).includes(t)))throw Error('GAME_SCOPE');
  for(const [n,t] of Object.entries(s.teams))if(Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t)?.score)!==s.scores[n])throw Error('ARCHIVE_SCORE_CONFLICT');
 }
 return manifest;
}
function run(a,books,targets,input){
 const m=scope(a,books,targets),ids=read('school-roster-identity-probe-v2'),prior=read('participation-gamebook-v2'),v3=read('participant-shadow-v3');
 if(v3.contract!=='ncaaf-participant-shadow-v3'||v3.verifiedOutcomesAdded!==0||ids.report.matchedReports!==102||prior.report.contract!=='ncaaf-school-participation-gamebook-v2'||input.length!==m.length||new Set(input.map(r=>r.gameId)).size!==m.length)throw Error('INPUT_SCOPE');
 const base=extend(books.candidateRows,ids.identityCandidates,prior.matches,new Set(ids.results.map(x=>x.gameId))),newMatches=[],newCandidates=[],reports=[],failures=[],before=read('new-participant-books-v1');
 for(const s of m){
  const x=input.find(r=>r.gameId===s.gameId);if(!x)throw Error('MISSING_RESULT');
  if(x.error){failures.push({gameId:s.gameId,reason:x.error});continue;}
  try{
   const {g,raw,rows}=archiveGame(a,s.gameId),r=audit(g,raw,rows,x.source),c=candidates(g,raw,rows,x.source,r);
   if(!c.length)throw Error('NO_CONFLICT_FREE_DEFENSIVE_ROWS');
   const p=participation(g,raw,rows,c,x.participation);if(!p.matches.length)throw Error('NO_PARTICIPATING_STAT_WITNESS');
   newCandidates.push(...c);newMatches.push(...p.matches);reports.push({gameId:g.id,date:g.date,candidateRows:c.length,matchedParticipants:p.matches.length,starterRows:p.matches.filter(r=>r.participationRole==='defense').length,completeList:p.counts.substitutesComplete});
  }catch(e){failures.push({gameId:s.gameId,reason:e.message});}
 }
 const results=[];
 for(const [cohort,rows] of [['EXACT_LISTED_PARTICIPANT_WITH_DEFENSIVE_TABLE',[...base.match,...before.newMatches,...newMatches]],['EXACT_DEFENSE_STARTER_WITH_DEFENSIVE_TABLE',[...base.starters,...before.newMatches.filter(r=>r.participationRole==='defense'),...newMatches.filter(r=>r.participationRole==='defense')]]]){
  const early=overlay(a[2024].rows,rows.filter(r=>r.date.startsWith('2024')),()=>true),late=overlay(a[2025].rows,rows.filter(r=>r.date.startsWith('2025')),()=>true);
  const q=transfer({games:a[2024].games,rows:early.rows},{games:a[2025].games,rows:late.rows}),scopes=q.results.filter(r=>['Defensive Interceptions','Interception Yards'].includes(r.stat));
  results.push({cohort,rows2024:early.selected,rows2025:late.selected,measuredScopes:scopes.filter(r=>r.metrics).length,scopes});
 }
 return {report:{contract:'ncaaf-new-participant-books-v2',reports,failures,priorVerifiedGames:before.report.reports.length,priorExactParticipants:before.report.addedExactParticipants,requests:m.length,addedCandidateRows:newCandidates.length,addedExactParticipants:newMatches.length,results,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,paidRequests:0,limitations:['Conditional school participant evidence; not exhaustive participation or market outcomes.']},newCandidates,newMatches};
}
if(require.main===module)try{const a=loadAll(),books=read('gamebook-expansion-v19'),targets=read('participant-target-plan-v1');if(process.argv[2]==='plan')fs.writeFileSync(process.argv[3],JSON.stringify(scope(a,books,targets)));else if(process.argv[2]==='audit'){const q=run(a,books,targets,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));fs.writeFileSync('.ncaaf-school-evidence/new-participant-books-v2.json',JSON.stringify(q));console.log('NCAAF_NEW_PARTICIPANT_BOOKS',JSON.stringify(q.report));}else throw Error('UNKNOWN_COMMAND');}catch(e){console.error(e.message);process.exitCode=1;}
