'use strict';
const fs=require('node:fs');
const {loadAll,plan,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
function scope(){
 const a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v19.json','utf8')),q=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json','utf8')),s=plan(a,p);
 if(q.report?.contract!=='ncaaf-school-participation-gamebook-v2'||q.report.verifiedOutcomesAdded!==0||q.report.projection_enabled!==false||q.report.completePublishedLists!==102)throw Error('PRIOR_VERIFIED_PARTICIPATION_REQUIRED');
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-roster-identity-probe-v1.json','utf8'));
 if(previous.report?.contract!=='ncaaf-school-roster-identity-probe-v1'||previous.report.results?.length!==2||previous.report.results.some(x=>x.status!=='EXACT_IDENTITY_CANDIDATE_ONLY'||x.counts.knownUnmatched||x.counts.knownRoleConflict)||previous.identityCandidates?.length!==272)throw Error('VERIFIED_TWO_GAME_PROBE_REQUIRED');
 const done=new Set(previous.report.results.map(r=>r.gameId)),selected=q.report.byGame.filter(g=>g.substitutesComplete&&!done.has(g.gameId));
 if(selected.length!==100||done.size!==2)throw Error('COMPLETE_LIST_SCOPE_REQUIRED');
 return selected.map(g=>{
  const source=s.find(x=>x.gameId===g.gameId),rows=archiveGame(a,g.gameId).rows;
  return {source,priorCounts:{listed:g.listed,exactIds:g.exactIds,unmapped:g.unmapped},box:rows.map(r=>({team:r.team,playerId:r.playerId})),known:q.matches.filter(x=>x.gameId===g.gameId).map(r=>({team:r.team,playerId:r.playerKey.replace(/^ncaaf:espn:/,''),role:r.participationRole}))};
 });
}
if(require.main===module)try{fs.writeFileSync(process.argv[2],JSON.stringify(scope()));}catch(e){console.error(e.message);process.exitCode=1;}
