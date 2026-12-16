'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {adaptiveUsageWeighting}=require('./nhl-deep-dive-adaptive-usage-weighting.cjs');
const {candidates}=require('./nhl-deep-dive-weighting.cjs');
const names=['recentMean','adaptiveRecency','adaptiveWorkload','adaptiveUsageRate','fixedRecency','usageAdjusted'];
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9);
function audit(rows){
 const dates=[...new Set(rows.map(r=>r.date))].sort(),cutoff=dates[Math.floor(dates.length*.6)];
 assert.ok(cutoff);
 const groups=new Map(),results={};
 for(const r of rows){const key=r.playerKey+':'+r.role;const a=groups.get(key)??[];a.push(r);groups.set(key,a);}
 const bucket=()=>({cases:0,eligible:0,withheld:0,shiftCases:0,models:Object.fromEntries(names.map(k=>[k,{n:0,absoluteError:0,baselineAbsoluteError:0,squaredError:0,baselineSquaredError:0}]))});
 for(const [role,stats] of Object.entries(fields))for(const stat of stats)results[role+':'+stat]={development:bucket(),holdout:bucket()};
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId)));
  for(let i=1;i<a.length;i++){
   const target=a[i],prior=a.slice(0,i).filter(r=>r.date<target.date),last=prior.at(-1);
   if(!last)continue;
   for(const stat of fields[target.role]){
    const b=results[target.role+':'+stat][target.date<cutoff?'development':'holdout'];
    b.cases++;
    const opts={stat,asOf:target.date},q=adaptiveUsageWeighting(prior,opts);
    assert.equal(q.productionEnabled,false);assert.equal(q.selectedModel,null);
    assert.deepEqual(q,adaptiveUsageWeighting([...prior,target],opts));
    assert.notEqual(q.status,'HISTORY_CONFLICT');
    if(!q.estimates){b.withheld++;continue;}
    b.eligible++;b.shiftCases+=Number(q.evidence.halfLifeAppearances===3);
    let j=prior.length-1;while(j>0&&['team','position','goalieRole','role'].every(k=>prior[j-1][k]===last[k]))j--;
    const current=prior.slice(j),baseline=current.reduce((s,r)=>s+r.stats[stat],0)/current.length;
    assert.equal(q.evidence.currentGames,current.length);
    near(q.estimates.currentRoleMean,baseline);
    assert.ok(q.evidence.recencyEffectiveGames<=current.length+1e-9&&q.evidence.workloadEffectiveGames<=current.length+1e-9);
    const existing=candidates(prior,stat).estimates;
    const estimates={...q.estimates,fixedRecency:existing.recencyWeighted,usageAdjusted:existing.usageAdjusted};
    for(const k of names){
     const v=estimates[k];if(v===null)continue;
     assert.ok(Number.isFinite(v)&&v>=0);
     const m=b.models[k],e=v-target.stats[stat],e0=baseline-target.stats[stat];
     m.n++;m.absoluteError+=Math.abs(e);m.baselineAbsoluteError+=Math.abs(e0);m.squaredError+=e*e;m.baselineSquaredError+=e0*e0;
    }
   }
  }
 }
 for(const b of Object.values(results))for(const s of Object.values(b)){
  assert.equal(s.eligible+s.withheld,s.cases);
  for(const m of Object.values(s.models)){
   assert.ok(m.n<=s.eligible);
   m.mae=m.n?m.absoluteError/m.n:null;m.baselineMAE=m.n?m.baselineAbsoluteError/m.n:null;
   m.rmse=m.n?Math.sqrt(m.squaredError/m.n):null;m.baselineRMSE=m.n?Math.sqrt(m.baselineSquaredError/m.n):null;
   m.beatsBaseline=m.n?m.mae<m.baselineMAE&&m.rmse<m.baselineRMSE:null;
  }
 }
 assert.equal(Object.keys(results).length,11);
 assert.ok(Object.values(results).every(b=>b.holdout.eligible>0&&b.development.eligible>0));
 return {status:'EXPLORATORY_MATCHED_WEIGHTING_COMPARISON',cutoff,results,productionEnabled:false,selectedModel:null,limitations:['Chronological 60/40 date split within one cached sample; not an independent season.','Each candidate compared with the current-role mean on its own eligible cases.','No model promotion or market-line calibration.']};
}
module.exports={audit};
