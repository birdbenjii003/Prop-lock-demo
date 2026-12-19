'use strict';
const assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
async function main(){
 // Confirm the existing 412-game checkpoint before any new request.
 const base=await batch({offline:true,target:448,dates:DENSE_DATES});assert.equal(base.report.status,'BOUNDED_HISTORY_READY');assert.equal(base.report.requests,0);
 const q=await batch({target:512,dates:DENSE_DATES,budget:32});
 const r=q.report;console.log('NCAAB_COVERAGE_EXPANSION',JSON.stringify({status:r.status,baseGames:base.report.completed,target:r.target,selected:r.selected,completed:r.completed,coverageContexts:r.coverageContexts,addedGames:r.addedGames,teams:r.teams,players:r.players,depth:r.depth,currentTeamDepth:r.currentTeamDepth,requests:r.requests,blocker:r.blocker,productionEnabled:false}));
 assert.equal(r.baseGames,base.report.completed);assert.ok(r.completed>=base.report.completed);assert.ok(r.requests<=32);if(r.blocker)throw Error('Coverage collection blocked; inspect diagnostic before retry');
 if(r.status==='BOUNDED_HISTORY_READY'){
  const cached=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(cached.report.status,'BOUNDED_HISTORY_READY');assert.equal(cached.report.requests,0);
  const a=require('./ncaab-readiness-audit.cjs').readiness(cached.rows,cached.teamEvidence);console.log('NCAAB_EXPANDED_READINESS',JSON.stringify(a));
 }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
