'use strict';
const assert=require('node:assert/strict');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs'),{createDeepDive,volumeFor}=require('./ncaaf-deep-dive.cjs');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const nextDay=d=>new Date(Date.parse(d)+86400000).toISOString().slice(0,10);
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8*Math.max(1,Math.abs(b)),`Expected ${b}, got ${a}`);
function audit({rows,games}){
 const grouped=new Map();for(const r of rows){const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 const engine=createDeepDive(rows),counts={reports:0,historyReady:0,usageReady:0,headToHeadReady:0,conflicts:0,cutoffChecks:0},stats={};
 for(const [playerKey,a] of grouped){a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const last=a.at(-1),asOf=nextDay(last.date);let start=a.length-1;while(start>0&&a[start-1].team===last.team)start--;const prior=a.slice(start);
  for(const stat of new Set(a.flatMap(r=>Object.keys(r.stats)))){
   const values=prior.filter(r=>Object.hasOwn(r.stats,stat)).map(r=>r.stats[stat]),line=values.length?Math.floor(values.reduce((s,v)=>s+v,0)/values.length)+.5:0;
   const input={playerKey,stat,line,asOf,opponent:last.opponent},q=engine.run(input);assert.ok(q.currentTeam,q.reason);assert.equal(q.currentTeam.games,values.length);assert.equal(q.currentTeam.boxAppearances,prior.length);assert.equal(q.currentTeam.missingStatRows,prior.length-values.length);
   const c=stats[stat]??={reports:0,historyReady:0,usageReady:0};c.reports++;counts.reports++;assert.equal(q.projection_enabled,false);assert.equal(q.overProbability,null);assert.equal(q.predictiveRange,null);
   if(values.length>=5){close(q.currentTeam.average,values.reduce((s,v)=>s+v,0)/values.length);close(q.currentTeam.lineComparison.aboveFrequency,values.filter(v=>v>line).length/values.length);close(q.currentTeam.lineComparison.belowFrequency,values.filter(v=>v<line).length/values.length);c.historyReady++;counts.historyReady++;}else assert.equal(q.currentTeam.average,null);
   const keys=volumeFor(stat),pairs=prior.filter(r=>Object.hasOwn(r.stats,stat)&&keys.length&&keys.every(k=>Object.hasOwn(r.stats,k)&&r.stats[k]>=0));assert.equal(q.usage.currentTeam.games,pairs.length);if(pairs.length>=5){close(q.usage.currentTeam.average,pairs.reduce((s,r)=>s+keys.reduce((t,k)=>t+r.stats[k],0),0)/pairs.length);c.usageReady++;counts.usageReady++;}else assert.equal(q.usage.currentTeam.average,null);
   counts.headToHeadReady+=Number(q.headToHead.average!==null);counts.conflicts+=Number(q.conflicts.length>0);
  }
 }
 // Independently remove target-date and later games for a deterministic subset of held-out players.
 const eligible=[...grouped].filter(([,a])=>a.length>=6).slice(0,20);
 for(const [playerKey,a] of eligible){const last=a.at(-1),stat=Object.keys(last.stats)[0],input={playerKey,stat,line:10.5,asOf:last.date,opponent:null};assert.deepEqual(engine.run(input),createDeepDive(rows.filter(r=>r.date<last.date)).run(input));counts.cutoffChecks++;}
 assert.ok(counts.historyReady>0&&counts.usageReady>0&&counts.cutoffChecks>0);return {games:games.length,players:grouped.size,statCategories:Object.keys(stats).length,...counts,stats,requests:0,calibrationPerformed:false};
}
if(require.main===module){try{const c=loadNormalized();assert.ok(c.games.length>=96);console.log('NCAAF_DEEP_DIVE_AUDIT',JSON.stringify({status:'BOUNDED_DEEP_DIVE_VALIDATED',...audit(c)}));}catch(e){console.error(e);process.exitCode=1;}}
module.exports={audit};
