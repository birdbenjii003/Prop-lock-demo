'use strict';
const assert=require('node:assert/strict');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs'),{loadSource}=require('./ncaaf-trait-match-audit.cjs'),{createWorkspace,METHOD_LABELS}=require('./ncaaf-research-workspace.cjs');
function audit(cache,sourceEvidence){
 const {rows,games}=cache,w=createWorkspace({rows,games,sourceEvidence}),grouped=new Map();for(const r of rows){const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 const seenStats=new Set(),counts={searches:0,combinedReports:0,individualReports:0,historyReady:0,conditionalReady:0,sourceReady:0,peerReady:0,relativeReady:0,conflicts:0,signedReports:0};
 for(const [playerKey,a] of grouped){a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const last=a.at(-1),asOf=new Date(Date.parse(last.date)+86400000).toISOString().slice(0,10),lookup=w.search({query:playerKey,asOf});assert.equal(lookup.totalMatches,1);assert.equal(lookup.players[0].playerKey,playerKey);assert.equal(lookup.players[0].latestObservedTeam,last.team);assert.equal(lookup.players[0].historicalAppearances,a.length);counts.searches++;
  for(const stat of new Set(a.flatMap(r=>Object.keys(r.stats)))){
   const values=a.filter(r=>Object.hasOwn(r.stats,stat)).map(r=>r.stats[stat]),line=Math.floor(values.reduce((s,v)=>s+v,0)/values.length)+.5,input={playerKey,stat,line,asOf,opponent:last.opponent},q=w.run(input),r=q.report;assert.ok(r,q.reason);assert.equal(q.projection_enabled,false);assert.equal(q.overProbability,null);assert.equal(q.marketLineVerified,false);assert.equal(q.historicalTeam,last.team);assert.equal(r.evidenceDependence.combinedScore,null);assert.equal(r.automaticAdjustment,null);
   for(const k of Object.keys(METHOD_LABELS)){assert.equal(r[k].playerKey,playerKey);assert.equal(r[k].stat,stat);assert.equal(r[k].line,line);assert.equal(r[k].asOf,asOf);assert.equal(r[k].opponent,last.opponent);assert.equal(r[k].projection_enabled,false);}
   assert.ok(r.historicalReferences.every(x=>x.kind==='HISTORICAL'));assert.ok(r.conditionalReferences.every(x=>x.kind==='CONDITIONAL'));assert.equal(r.references.filter(x=>x.method==='Trait Match').length,r.traitMatch.peerSample.average===null?0:1);assert.ok(r.references.every(x=>Number.isFinite(x.value)&&x.relation===(x.value>line?'ABOVE':x.value<line?'BELOW':'EQUAL')));
   counts.combinedReports++;counts.historyReady+=Number(r.deepDive.currentTeam.average!==null);counts.conditionalReady+=Number(r.conditionalReferences.length>0);counts.sourceReady+=Number(r.traitMatch.reliability.sourceReady);counts.peerReady+=Number(r.traitMatch.reliability.peerReady);counts.relativeReady+=Number(r.traitMatch.reliability.relativeReady);counts.conflicts+=Number(r.flags.length>0);counts.signedReports+=Number(r.references.some(x=>x.value<0));
   if(!seenStats.has(stat)||counts.searches<=3){for(const [method,label] of Object.entries(METHOD_LABELS)){const x=w.run({...input,method});assert.deepEqual(x.detail,r[method]);assert.deepEqual(x.references,r.references.filter(v=>v.method===label));counts.individualReports++;}}
   seenStats.add(stat);
  }
 }
 assert.equal(seenStats.size,46);assert.ok(counts.historyReady&&counts.conditionalReady&&counts.sourceReady);return {games:games.length,players:grouped.size,statCategories:seenStats.size,...counts,requests:0,predictionsEnabled:false,calibrationPerformed:false,browserIntegration:false};}
if(require.main===module){try{const c=loadNormalized();assert.ok(c.games.length>=96);console.log('NCAAF_WORKSPACE_AUDIT',JSON.stringify({status:'BOUNDED_RESEARCH_WORKSPACE_VALIDATED',...audit(c,loadSource(c))}));}catch(e){console.error(e);process.exitCode=1;}}
module.exports={audit};
