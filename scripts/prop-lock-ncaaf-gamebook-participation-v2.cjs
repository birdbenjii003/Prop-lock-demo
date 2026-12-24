'use strict';
const fs=require('node:fs');
const {loadAll,plan,archiveGame,participation}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {candidateCoverage}=require('./prop-lock-ncaaf-gamebook-expansion-stage15.cjs');
function retryPlan(scope,prior){
 if(prior.report?.contract!=='ncaaf-school-participation-gamebook-v1'||prior.report.verifiedOutcomesAdded!==0||prior.report.calibrationVerified!==false||prior.report.projection_enabled!==false||prior.report.parsedGameReports!==117||prior.report.failures?.length!==12||prior.report.byGame?.length!==117||prior.matches?.length!==4543||scope.length!==129)throw Error('STAGE20_CACHE_REQUIRED');
 const ids=[...prior.report.byGame,...prior.report.failures].map(x=>x.gameId);
 if(new Set(ids).size!==129||new Set(scope.map(s=>s.gameId)).size!==129||scope.some(s=>!ids.includes(s.gameId)))throw Error('PRIOR_SCOPE_CONFLICT');
 const failed=new Set(prior.report.failures.map(x=>x.gameId));
 return scope.filter(s=>failed.has(s.gameId));
}
function audit(a,p,prior,scope,input){
 if(input.length!==scope.length||new Set(input.map(x=>x.gameId)).size!==12||scope.some(s=>!input.some(x=>x.gameId===s.gameId)))throw Error('RETRY_RESULT_SCOPE');
 const byGame=[...prior.report.byGame],matches=[...prior.matches],failures=[],retryResults=[];
 const totals={...prior.report.totals};
 for(const s of scope){
  const x=input.find(x=>x.gameId===s.gameId);
  try{
   if(x.error)throw Error(x.error);
   const {g,raw,rows}=archiveGame(a,s.gameId),c=p.candidateRows.filter(r=>r.gameId===g.id);
   const q=participation(g,raw,rows,c,x);
   if(!q.counts.exactIds||!q.matches.length)throw Error('NO_EXACT_PARTICIPATION_EVIDENCE');
   matches.push(...q.matches);
   for(const [k,v] of Object.entries(q.counts))if(Number.isSafeInteger(v))totals[k]=(totals[k]??0)+v;
   byGame.push({gameId:g.id,date:g.date,...q.counts,withheld:q.withheld,substituteWithheldReason:x.substituteWithheldReason??null});
   retryResults.push({gameId:g.id,status:'RECOVERED',exactIds:q.counts.exactIds,substitutesComplete:q.counts.substitutesComplete});
  }catch(e){failures.push({gameId:s.gameId,date:s.date,reason:e.message});retryResults.push({gameId:s.gameId,status:'WITHHELD',reason:e.message});}
 }
 if(byGame.length+failures.length!==129||new Set(matches.map(r=>JSON.stringify([r.gameId,r.team,r.playerKey]))).size!==matches.length)throw Error('MERGED_SCOPE_CONFLICT');
 const report={...prior.report,contract:'ncaaf-school-participation-gamebook-v2',retryRequests:scope.length,schoolRequests:prior.report.schoolRequests+scope.length,parsedGameReports:byGame.length,completePublishedLists:byGame.filter(x=>x.substitutesComplete).length,fullyMappedListedGameReports:byGame.filter(x=>x.substitutesComplete&&x.unmapped===0).length,byGame,matches:undefined,totals,failures,retryResults,defensiveStarterCoverage:candidateCoverage(matches.filter(r=>r.participationRole==='defense')),listedPositiveCoverage:candidateCoverage(matches.filter(r=>r.positiveDefenseAction))};
 return {report,matches};
}
if(require.main===module){try{
 const a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v19.json','utf8')),prior=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v1.json','utf8')),scope=retryPlan(plan(a,p),prior);
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(scope));console.log('NCAAF_PARTICIPATION_RETRY_PLAN',JSON.stringify({games:scope.length}));}
 else if(process.argv[2]==='audit'){const q=audit(a,p,prior,scope,JSON.parse(fs.readFileSync(process.argv[3],'utf8'))),{byGame,...summary}=q.report;fs.writeFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json',JSON.stringify(q));console.log('NCAAF_PARTICIPATION_RETRY_GATE',JSON.stringify(summary));}
 else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={retryPlan};
