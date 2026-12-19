'use strict';
const assert=require('node:assert/strict'),{NBA_STATS}=require('./nba-history-foundation'),{createResearch}=require('./ncaab-research.cjs'),{loadCache,latestEligible}=require('./ncaab-current-cache-research.cjs');
function audit(rows,teamEvidence){
 const targets=latestEligible(rows),engine=createResearch(rows,{teamEvidence}),stats={};
 for(const [stat,read] of Object.entries(NBA_STATS)){
  const x=stats[stat]={reports:0,styleReady:0,relativeOpponentReady:0,strictPeersReady:0,stylePeersReady:0,styleCompared:0,styleMatched:0,appearanceTimingReady:0};
  for(const {target,prior} of targets){
   const q=engine.run({playerKey:target.playerKey,stat,line:Math.floor(prior.reduce((s,r)=>s+read(r),0)/prior.length)+.5,asOf:target.date,opponent:target.opponent});
   const t=q.traitMatch,u=t.upgradedEvidence;assert.ok(u);assert.equal(q.projection_enabled,false);assert.equal(t.automaticAdjustment,null);assert.equal(u.reliability.combinedScore,null);
   assert.ok(u.stylePeers.appearances<=t.peerSample.appearances);if(u.stylePeers.status==='DESCRIPTIVE_STYLE_SAMPLE')assert.ok(t.status==='DESCRIPTIVE_TRAIT_MATCH');
   x.reports++;x.styleReady+=Number(u.playerArchetype.status==='OBSERVED_STYLE_PROFILE');x.relativeOpponentReady+=Number(u.relativeOpponent.status==='OBSERVED_RELATIVE_OPPONENT_CONTEXT');x.strictPeersReady+=Number(t.status==='DESCRIPTIVE_TRAIT_MATCH');x.stylePeersReady+=Number(u.stylePeers.status==='DESCRIPTIVE_STYLE_SAMPLE');x.styleCompared+=u.styleFunnel.compared;x.styleMatched+=u.styleFunnel.matched;x.appearanceTimingReady+=Number(u.reliability.appearanceTiming.status==='DESCRIPTIVE_EVIDENCE_AVAILABLE');
  }
 }
 return {targets:targets.length,stats,productionEnabled:false,calibrationVerified:false};
}
async function main(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),season=Number(today.slice(0,4))+(Number(today.slice(5,7))>=8?1:0);
 const c=loadCache({season}),{batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),p=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(p.report.status,'BOUNDED_HISTORY_READY');assert.equal(p.report.requests,0);
 console.log('NCAAB_TRAIT_UPGRADE_AUDIT',JSON.stringify({status:'DESCRIPTIVE_TRAIT_UPGRADE_VALIDATED',current:{games:c.games.length,...audit(c.rows,c.teamEvidence)},prior:{games:p.report.completed,...audit(p.rows,p.teamEvidence)},requests:0,productionEnabled:false,accuracyValidated:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={audit};
