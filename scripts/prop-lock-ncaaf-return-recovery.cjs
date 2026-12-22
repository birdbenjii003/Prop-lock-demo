'use strict';
// One bounded prior-season development collection. No 2025 mutation or market calls.
const fs=require('node:fs');
const {returnPlan,sourceCoverage}=require('./prop-lock-ncaaf-sparse-audit.cjs');
const {validateSeason,transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {plan,fill}=require('./prop-lock-ncaaf-calibration-coverage.cjs');
const {DATES,readPriorSchedules}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const BASE=249,MAX=96;
function selection(archive,schedule,limit=MAX){
 const targeted=returnPlan(archive,schedule,limit),existing=new Set(archive.games.map(g=>g.id));
 const byId=new Map(schedule.map(g=>[g.id,g])),targetIds=targeted.selected.map(g=>g.id);
 const selected=new Set([...existing,...targetIds]);
 const remaining=limit-targetIds.length;
 // Allocate spare requests to entire known schedule trajectories, never isolated
 // games merely to reach a number. This can cover returners not yet observed.
 const extra=plan(schedule,selected,{target:existing.size+limit,maxNew:remaining}).additions;
 const additions=[...targetIds.map(id=>byId.get(id)),...extra];
 if(additions.length>limit||new Set(additions.map(g=>g.id)).size!==additions.length||additions.some(g=>existing.has(g.id)))throw Error('RECOVERY_PLAN_CONFLICT');
 return {targeted:targetIds.length,trajectory:extra.length,additions};
}
const returns=['Kick Returns','Punt Returns','Kick Return Yards','Punt Return Yards','Longest Kick Return','Longest Punt Return','Kick Return TDs','Punt Return TDs'];
function summarize(a){return {measured:a.measuredScopes,total:a.totalScopes,returns:a.results.filter(x=>returns.includes(x.stat)).map(x=>({stat:x.stat,coverage:x.coverage,measured:!!x.metrics}))};}
function assertFiles(dir,archive){
 const files=fs.readdirSync(dir).filter(f=>/^game-\d+\.json$/.test(f)).map(f=>f.slice(5,-5)),ids=new Set(archive.games.map(g=>g.id));
 if(files.length!==ids.size||files.some(id=>!ids.has(id)))throw Error('ARCHIVE_FILE_SCOPE_CONFLICT');
}
async function run({collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const dir='.ncaaf-history-2024',current=loadNormalized({now}),before=loadNormalized({dir,dates:DATES,now});
 validateSeason(before,2024);validateSeason(current,2025);assertFiles(dir,before);assertFiles('.ncaaf-source-cache',current);
 if(current.games.length!==480||before.games.length<BASE||before.games.length>BASE+MAX||collect&&before.games.length!==BASE)throw Error('RECOVERY_ARCHIVE_SCOPE_INVALID');
 const schedule=await readPriorSchedules(dir,{now});
 const old=transfer(before,current);
 const p=before.games.length===BASE?selection(before,schedule.games):{targeted:0,trajectory:0,additions:[]};
 const result=collect?await fill(dir,p.additions,{fetcher,now,pause}):{requests:0,completed:0,failed:[]};
 if(result.failed.length)throw Error('RETURN_RECOVERY_STOPPED:'+result.failed[0].reason);
 const after=loadNormalized({dir,dates:DATES,now});assertFiles(dir,after);
 if(after.games.length!==before.games.length+result.completed||after.games.length>BASE+MAX||result.completed!==result.requests||collect&&result.completed!==p.additions.length)throw Error('RECOVERY_COMPLETION_CONFLICT');
 const final=collect?transfer(after,current):old;
 return {contract:'ncaaf-return-recovery-v1',priorGamesBefore:before.games.length,priorGamesAfter:after.games.length,currentGames:480,priorRows:after.rows.length,currentRows:current.rows.length,summaryRequests:result.requests,scheduleRequests:schedule.requests,oddsRequests:0,plannedTargetedGames:p.targeted,plannedTrajectoryGames:p.trajectory,collectionExecuted:collect,before:summarize(old),after:summarize(final),priorSparseCoverage:sourceCoverage(after.rows),projection_enabled:false,calibrationVerified:false,independentHoldout:false,missingValuesInferred:false,developmentOnly:true};
}
if(require.main===module){const collect=process.argv.includes('--collect');if(collect&&process.env.NCAAF_RETURN_RECOVERY_APPROVED!=='true'){console.error('EXPLICIT_RECOVERY_APPROVAL_REQUIRED');process.exitCode=1;}else run({collect}).then(a=>console.log('NCAAF_RETURN_RECOVERY',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={selection,summarize,run,assertFiles};
