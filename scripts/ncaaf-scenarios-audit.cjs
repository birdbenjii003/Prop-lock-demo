'use strict';
const assert=require('node:assert/strict');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs'),{createScenarios,supported}=require('./ncaaf-scenarios.cjs'),{volumeFor}=require('./ncaaf-deep-dive.cjs');
function audit({rows,games}){
 const grouped=new Map();for(const r of rows){const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 const engine=createScenarios(rows),counts={reports:0,conditionalReady:0,sparseOrUnsupported:0,historySplitReady:0,manualContextChecks:0,cutoffChecks:0},stats={};
 for(const [playerKey,a] of grouped){a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const last=a.at(-1),asOf=new Date(Date.parse(last.date)+86400000).toISOString().slice(0,10);let start=a.length-1;while(start>0&&a[start-1].team===last.team)start--;const prior=a.slice(start),recent=prior.slice(-10);
  for(const stat of new Set(a.flatMap(r=>Object.keys(r.stats)))){
   const input={playerKey,stat,line:10.5,asOf,opponent:last.opponent},q=engine.run(input),w=q.workload,keys=volumeFor(stat),c=stats[stat]??={reports:0,conditionalReady:0};assert.ok(w,q.reason);counts.reports++;c.reports++;assert.equal(q.projection_enabled,false);assert.equal(q.automaticAdjustment,null);assert.equal(q.liveContext.verified,false);
   const expected=prior.filter(r=>Number.isSafeInteger(r.finalMargin)&&r.finalMargin!==0&&Math.abs(r.finalMargin)<=200);assert.equal(q.historical.knownMarginGames,expected.length);assert.equal(q.historical.margin.close.production.games,expected.filter(r=>Math.abs(r.finalMargin)<=7&&Object.hasOwn(r.stats,stat)).length);
   counts.historySplitReady+=Number(Object.values(q.historical.margin).some(x=>x.production.average!==null));
   if(w.status==='CONDITIONAL_WORKLOAD_ONLY'){
    const components=keys.length===2?['Rushing Yards','Receiving Yards']:[stat],pairs=recent.filter(r=>Object.hasOwn(r.stats,stat)&&keys.every(k=>Object.hasOwn(r.stats,k)&&r.stats[k]>=0)&&(keys.length===1||components.every(k=>Object.hasOwn(r.stats,k))));assert.equal(w.pairedGames,pairs.length);assert.ok(pairs.length>=5&&supported(stat,keys));
    for(let i=0;i<keys.length;i++){const k=keys[i],c=components[i];assert.ok(Math.abs(w.rates[k]-pairs.reduce((a,r)=>a+r.stats[c],0)/pairs.reduce((a,r)=>a+r.stats[k],0))<1e-8);}
    for(const ref of w.references)assert.ok(Math.abs(ref.estimate-keys.reduce((n,k)=>n+ref.workload[k]*w.rates[k],0))<1e-8);
    assert.equal(w.range.low,Math.min(...w.references.map(x=>x.estimate)));assert.equal(w.range.high,Math.max(...w.references.map(x=>x.estimate)));counts.conditionalReady++;c.conditionalReady++;
    if(counts.manualContextChecks<50){const z=engine.run({...input,manualContext:{temperatureF:90,windMph:5,availability:'limited'}});assert.deepEqual(z.workload,w);counts.manualContextChecks++;}
   }else{assert.equal(w.range,null);assert.equal(w.references.length,0);counts.sparseOrUnsupported++;}
  }
 }
 for(const [playerKey,a] of [...grouped].filter(([,a])=>a.length>=6).slice(0,20)){const last=a.at(-1),input={playerKey,stat:Object.keys(last.stats)[0],line:10.5,asOf:last.date};assert.deepEqual(engine.run(input),createScenarios(rows.filter(r=>r.date<last.date)).run(input));counts.cutoffChecks++;}
 assert.ok(counts.conditionalReady>0&&counts.manualContextChecks>0&&counts.cutoffChecks>0);return {games:games.length,players:grouped.size,statCategories:Object.keys(stats).length,...counts,stats,requests:0,calibrationPerformed:false};
}
if(require.main===module){try{const c=loadNormalized();assert.ok(c.games.length>=96);console.log('NCAAF_SCENARIOS_AUDIT',JSON.stringify({status:'BOUNDED_SCENARIOS_VALIDATED',...audit(c)}));}catch(e){console.error(e);process.exitCode=1;}}
module.exports={audit};
