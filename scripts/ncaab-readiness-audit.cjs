'use strict';
const assert=require('node:assert/strict');
const {NBA_STATS}=require('./nba-history-foundation');
const {createResearch}=require('./ncaab-research.cjs');
const {audit:rangeAudit}=require('./ncaab-range-audit.cjs');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
function readiness(rows,teamEvidence=new Map()){
 const groups=new Map();for(const r of rows){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 const population={players:groups.size,noPrior:0,teamChanged:0,ready:0,sparse:0},ready=[],sparse=[];
 for(const [key,a] of groups){a.sort(order);const target=a.at(-1),prior=a.filter(r=>r.date<target.date);
  if(!prior.length){population.noPrior++;continue;}
  if(prior.at(-1).team!==target.team){population.teamChanged++;continue;}
  let i=prior.length-1;while(i>0&&prior[i-1].team===target.team)i--;
  const current=prior.slice(i),entry={target,prior,current};
  if(current.length>=5){population.ready++;ready.push(entry);}else{population.sparse++;sparse.push(entry);}
 }
 const sample=[],teams=new Set();for(const e of sparse.sort((a,b)=>a.target.playerKey.localeCompare(b.target.playerKey))){if(teams.has(e.target.team))continue;teams.add(e.target.team);sample.push(e);if(sample.length===24)break;}
 const engine=createResearch(rows,{teamEvidence}),stats={};
 for(const {target,prior,current} of [...ready,...sample]){
  for(const [stat,read] of Object.entries(NBA_STATS)){
   const line=Math.floor(prior.reduce((s,r)=>s+read(r),0)/prior.length)+.5;
   const q=engine.run({playerKey:target.playerKey,stat,line,asOf:target.date,opponent:target.opponent});
   assert.ok(q.deepDive&&q.scenarios&&q.traitMatch,'Missing three-method report '+target.playerKey+' '+stat);
   const d=q.deepDive,s=q.scenarios,t=q.traitMatch,values=current.map(read),isReady=current.length>=5;
   assert.equal(d.currentTeam.games,current.length);assert.equal(d.all.games,prior.length);
   assert.equal(d.currentTeam.average,isReady?values.reduce((a,b)=>a+b,0)/values.length:null);
   if(isReady){assert.equal(d.currentTeam.lineComparison.above,values.filter(v=>v>line).length);assert.equal(d.currentTeam.lineComparison.below,values.filter(v=>v<line).length);}
   assert.equal(s.references.length,isReady?3:0);
   assert.ok(s.historicalGameScript&&t.calendar&&t.opponentGameContext?.sourceTeamContext);
   const peer=t.peerSample;assert.equal(t.peerFunnel.traitMatched,peer.appearances);
   const peerReady=peer.appearances>=15&&peer.players>=5&&peer.games>=5;
   assert.equal(t.status==='DESCRIPTIVE_TRAIT_MATCH',peerReady);
   if(!peerReady)assert.equal(peer.average,null);
   const source=t.opponentGameContext.sourceTeamContext.all;
   assert.equal(source.status==='SOURCE_TEAM_BOX_SCORE',source.games>=5);
   assert.equal(source.allowed!==null,source.games>=5);
   for(const x of [d,s,t]){assert.equal(x.productionEnabled,false);assert.equal(x.overProbability,null);assert.equal(x.underProbability,null);assert.equal(x.predictiveRange,null);}
   assert.equal(q.projection_enabled,false);assert.equal(q.adjustedRange,null);assert.equal(q.evidenceDependence.combinedScore,null);
   assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
   const z=stats[stat]??={reports:0,deepDiveReady:0,conditionalScenariosReady:0,opponentTeamReady:0,headToHeadReady:0,traitPeerReady:0,allThreeEvidenceReady:0,sparseWithheld:0,observedRangeReady:0,shootingVolumeReady:0,conflicting:0};
   z.reports++;z.deepDiveReady+=Number(isReady);z.conditionalScenariosReady+=Number(s.references.length>0);z.opponentTeamReady+=Number(isReady&&source.games>=5);z.headToHeadReady+=Number(isReady&&d.headToHead.games>=5);z.traitPeerReady+=Number(isReady&&peerReady);z.allThreeEvidenceReady+=Number(isReady&&source.games>=5&&peerReady);z.sparseWithheld+=Number(!isReady);z.observedRangeReady+=Number(isReady&&d.observedRange!==null);z.shootingVolumeReady+=Number(isReady&&d.usage.shootingVolume.currentTeam.status==='OBSERVED_SHOOTING_VOLUME');z.conflicting+=Number(d.conflicts.length>0);
  }
 }
 const ranges=rangeAudit(rows).stats,rangeStatus=Object.fromEntries(Object.entries(ranges).map(([k,v])=>[k,{evaluated:v.evaluated,coverage:v.empirical.coverage,nominalCoverage:v.nominalCoverage,status:v.status}]));
 return {status:'BOUNDED_RESEARCH_READINESS_AUDIT',population,sparseProfilesTested:sample.length,stats,rangeStatus,productionEnabled:false,foundationComplete:false,blockers:['FULL_SEASON_AND_CONFERENCE_COVERAGE_NOT_VERIFIED','CURRENT_ROTATION_AND_LIVE_INJURIES_NOT_VERIFIED','LIVE_MARKET_LINE_AND_RESULT_GRADING_NOT_VERIFIED','INDEPENDENT_CALIBRATION_NOT_VERIFIED'],limitations:['Latest held-out appearance per player; all ready profiles plus up to 24 sparse profiles from distinct teams. Synthetic comparison line only.','Peer and team-context coverage counted among current-team history-ready profiles. Conditional workload scenarios are not live projections.','Range audit describes a selected historical sample, not independent calibration.']};
}
async function main(){
 const {report,rows,teamEvidence}=await batch({offline:true,target:448,dates:DENSE_DATES});
 assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);
 const q=readiness(rows,teamEvidence);assert.ok(q.population.ready>0);assert.equal(Object.keys(q.stats).length,11);assert.equal(Object.keys(q.rangeStatus).length,11);
 console.log('NCAAB_READINESS_AUDIT',JSON.stringify({...q,history:{games:report.completed,teams:report.teams,rows:report.rows,scheduleDays:report.scheduleDays,requests:report.requests}}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={readiness};
