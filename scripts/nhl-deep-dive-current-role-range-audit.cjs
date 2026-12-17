'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {lineConsistency}=require('./nhl-deep-dive-line-consistency.cjs');
const {alternateReferences}=require('./nhl-deep-dive-alternate-references.cjs');
const {compareRanges,bounds,relation,scaleFor}=require('./nhl-deep-dive-ranges.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||String(a.gameId).localeCompare(String(b.gameId));
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const same=(a,b)=>['team','role','position','goalieRole'].every(k=>a[k]===b[k]);
function buildCases(rows){
 const groups=new Map(),samples={},withheld={};
 for(const [role,stats] of Object.entries(fields))for(const stat of stats){const key=role+':'+stat;samples[key]=[];withheld[key]=0;}
 for(const r of rows){assert.ok(fields[r.role]);const key=JSON.stringify([r.playerKey,r.role]),a=groups.get(key)??[];a.push(r);groups.set(key,a);}
 for(const a of groups.values()){
  a.sort(order);
  assert.equal(new Set(a.map(r=>String(r.gameId))).size,a.length);
  for(let i=0;i<a.length;i++){
   const target=a[i],prior=a.slice(0,i).filter(r=>r.date<target.date),last=prior.at(-1);
   let start=prior.length-1;while(start>0&&same(prior[start-1],last))start--;
   const current=last?prior.slice(start):[];
   for(const stat of fields[target.role]){
    const key=target.role+':'+stat;
    if(current.length<5||(target.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(last.goalieRole))){withheld[key]++;continue;}
    // All features are from earlier dates; the target opponent is a retrospective schedule proxy.
    // The target's actual team, position, role subtype and ice time are never used as features.
    const values=current.map(r=>r.stats[stat]),m=mean(values),sd=Math.sqrt(mean(values.map(v=>(v-m)**2))),line=Math.floor(m)+.5;
    const c=lineConsistency(prior,{stat,line,opponent:target.opp});
    assert.equal(c.current.status,'OBSERVED');assert.equal(c.current.games,current.length);assert.ok(Math.abs(c.current.mean-m)<1e-9&&Math.abs(c.current.standardDeviation-sd)<1e-9);
    const q=alternateReferences({lineConsistency:c},{line});
    assert.equal(q.productionEnabled,false);assert.equal(q.projection,null);assert.equal(q.baseline.value,m);
    samples[key].push({date:target.date,gameId:target.gameId,playerKey:target.playerKey,estimate:m,actual:target.stats[stat],sd,depth:current.length,conflict:q.status==='OBSERVED_CONFLICT',line});
   }
  }
 }
 return {samples,withheld};
}
function verify(cases,result){
 assert.equal(result.productionEnabled,false);assert.equal(result.independentValidation,false);assert.equal(result.marketLinesVerified,false);
 const fit=cases.filter(c=>c.date<result.cutoff),test=cases.filter(c=>c.date>=result.cutoff);
 assert.equal(fit.length,result.calibration.cases);assert.equal(test.length,result.holdout.cases);
 if(!result.methods){assert.equal(result.status,'INSUFFICIENT_EVIDENCE');return null;}
 assert.ok(fit.every(c=>c.date<result.cutoff)&&test.every(c=>c.date>=result.cutoff));
 const diagnostics={};
 for(const [name,scale] of [['fixed',()=>1],['volatility',c=>Math.max(1,c.sd)],['volatilityAndUncertainty',scaleFor]]){
  const m=result.methods[name],residuals=fit.map(c=>Math.abs(c.actual-c.estimate)/scale(c)).sort((a,b)=>a-b);
  assert.equal(m.radius,residuals[Math.ceil((residuals.length+1)*.8)-1]);
  // Test labels must not affect any fitted radius, even under an extreme outcome shift.
  let below=0,above=0,hits=0,width=0,score=0;
  const sides={ENTIRELY_ABOVE:0,ENTIRELY_BELOW:0,TOUCHES_OR_CROSSES:0};
  const buckets={conflict:[],noConflict:[],limitedDepth:[],deeperHistory:[]};
  for(const c of test){
   const r=bounds(c.estimate,m.radius,scale(c));
   assert.ok(Number.isInteger(r.low)&&Number.isInteger(r.high)&&r.low>=0&&r.high>=r.low);
   const low=c.actual<r.low,high=c.actual>r.high;
   below+=Number(low);above+=Number(high);hits+=Number(!low&&!high);width+=r.high-r.low;
   score+=r.high-r.low+10*Math.max(0,r.low-c.actual)+10*Math.max(0,c.actual-r.high);
   sides[relation(r,c.line)]++;
   for(const k of [c.conflict?'conflict':'noConflict',c.depth<10?'limitedDepth':'deeperHistory'])buckets[k].push({hit:!low&&!high,width:r.high-r.low});
  }
  assert.equal(m.groups.all.n,test.length);assert.equal(m.groups.all.hits,hits);assert.equal(m.groups.all.coverage,hits/test.length);assert.equal(m.groups.all.meanWidth,width/test.length);
  assert.deepEqual(m.lineRelations,sides);
  for(const [k,a] of Object.entries(buckets)){const b=m.groups[k];assert.equal(b.n,a.length);assert.equal(b.hits,a.filter(r=>r.hit).length);assert.equal(b.coverage,a.length?b.hits/a.length:null);assert.equal(b.meanWidth,a.length?mean(a.map(r=>r.width)):null);}
  diagnostics[name]={below,above,hits,meanIntervalScore:score/test.length,coverageMeasured:m.groups.all.coverage,meanWidth:m.groups.all.meanWidth,targetMet:m.groups.all.coverage>=.8};
 }
 const shifted=compareRanges([...fit,...test.map(c=>({...c,actual:c.actual+100}))]);
 for(const name of Object.keys(result.methods))assert.equal(shifted.methods[name].radius,result.methods[name].radius);
 return diagnostics;
}
function audit(rows){
 const {samples,withheld}=buildCases(rows),results={};
 for(const [key,cases] of Object.entries(samples)){
  const q=compareRanges(cases);
  const stats=verify(cases,q);
  results[key]={eligible:cases.length,withheld:withheld[key],...q,diagnostics:stats};
  assert.equal(cases.length+withheld[key],rows.filter(r=>r.role===key.split(':')[0]).length);
 }
 assert.equal(Object.keys(results).length,11);
 return {status:'EXPLORATORY_CURRENT_ROLE_RANGE_AUDIT',results,productionEnabled:false,independentValidation:false,selectedMethod:null,predictiveRange:null,limitations:['Current-role historical mean is the unchanged baseline; no adaptive estimate promotion.','Conflict uses observed player-history references only, not hypothetical peer adjustments.','Previously examined cache, chronological fit and holdout; not independent validation.','Retrospective observed appearances and opponent schedule proxy; no verified market lines.','80% target is an experimental marginal coverage target, not individual prop confidence.']};
}
module.exports={audit,buildCases,verify};
