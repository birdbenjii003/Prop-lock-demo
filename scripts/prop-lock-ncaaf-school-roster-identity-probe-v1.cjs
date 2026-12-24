'use strict';
const fs=require('node:fs');
const {loadAll,plan,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
function scope(){
 const a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v19.json','utf8')),q=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json','utf8')),s=plan(a,p);
 if(q.report?.contract!=='ncaaf-school-participation-gamebook-v2'||q.report.verifiedOutcomesAdded!==0||q.report.projection_enabled!==false||q.report.completePublishedLists!==102)throw Error('PRIOR_VERIFIED_PARTICIPATION_REQUIRED');
 const selected=q.report.byGame.filter(g=>g.date.startsWith('2025')&&g.substitutesComplete&&g.unmapped>0).sort((a,b)=>b.unmapped-a.unmapped||a.gameId.localeCompare(b.gameId)).slice(0,2);
 if(selected.length!==2)throw Error('TWO_KNOWN_GAMEBOOKS_REQUIRED');
 return selected.map(g=>{
  const source=s.find(x=>x.gameId===g.gameId),rows=archiveGame(a,g.gameId).rows;
  return {source,priorCounts:{listed:g.listed,exactIds:g.exactIds,unmapped:g.unmapped},box:rows.map(r=>({team:r.team,playerId:r.playerId})),known:q.matches.filter(x=>x.gameId===g.gameId).map(r=>({team:r.team,playerId:r.playerKey.replace(/^ncaaf:espn:/,''),role:r.participationRole}))};
 });
}
if(require.main===module)try{fs.writeFileSync(process.argv[2],JSON.stringify(scope()));}catch(e){console.error(e.message);process.exitCode=1;}
