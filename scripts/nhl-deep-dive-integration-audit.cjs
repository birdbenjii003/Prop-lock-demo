'use strict';
const assert=require('node:assert/strict');
const {run,deepDive,fields}=require('./nhl-research.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId);
const same=(a,b)=>['team','role','position','goalieRole'].every(k=>a[k]===b[k]);
function select(rows){
 const groups=new Map(),selected=[];
 for(const r of rows){const key=r.playerKey+':'+r.role,a=groups.get(key)??[];a.push(r);groups.set(key,a);}
 for(const role of Object.keys(fields)){
  const candidates=[];
  for(const a of groups.values()){
   if(a[0].role!==role)continue;a.sort(order);
   const target=a.at(-1),prior=a.filter(r=>r.date<target.date),last=prior.at(-1);
   if(!last||role==='GOALIE'&&!['STARTER','RELIEVER'].includes(last.goalieRole))continue;
   let start=prior.length-1;while(start>0&&same(prior[start-1],last))start--;
   candidates.push({target,prior,last,depth:prior.length-start});
  }
  candidates.sort((a,b)=>b.depth-a.depth||a.target.playerKey.localeCompare(b.target.playerKey));
  const deep=[];
  for(const c of candidates){if(c.depth>=10&&!deep.some(x=>x.last.team===c.last.team))deep.push(c);if(deep.length===2)break;}
  const sparse=candidates.find(c=>c.depth<5&&c.prior.length<5);
  const boundary=candidates.find(c=>c.prior.length>c.depth&&!deep.includes(c)&&c!==sparse);
  assert.equal(deep.length,2,'Missing deep cohort: '+role);assert.ok(sparse,'Missing sparse cohort: '+role);
  selected.push(...deep.map(c=>({...c,cohort:'DEEP'})),{...sparse,cohort:'SPARSE'},...(boundary?[{...boundary,cohort:'ROLE_BOUNDARY'}]:[]));
 }
 return selected;
}
function verify(q,own,opts){
 assert.ok(q.deepDive&&q.scenarios&&q.traitMatch,'Missing full report: '+JSON.stringify({opts,reason:q.reason}));
 assert.notEqual(q.status,'UNAVAILABLE',JSON.stringify(q.reason));
 const d=q.deepDive,s=d.researchSummary,last=own.at(-1),standalone=deepDive(own,opts.stat,opts.line,opts.opponent);
 for(const k of ['usage','advancedUsage','opportunityVolume','adaptiveUsageWeighting','lineConsistency','consistency','matchupHistory'])assert.deepEqual(d[k],standalone[k],k);
 if(opts.role==='GOALIE'&&opts.goalieRole!==null){
  const requested=deepDive(own.filter(r=>r.goalieRole===opts.goalieRole),opts.stat,opts.line,opts.opponent);
  for(const k of ['status','all','recent','h2h','venue','range']){
   assert.deepEqual(d[k],requested[k],'Requested-role overview: '+k);
   assert.deepEqual(d.chronologicalOverview[k]??null,standalone[k]??null,'Complete chronology: '+k);
  }
  assert.equal(s.historyScope,'ALL_CHRONOLOGICAL_APPEARANCES');
  assert.deepEqual(s.requestedRoleHistory.all,d.all);
  assert.equal(s.requestedRoleHistory.goalieRole,opts.goalieRole);
 }else for(const k of ['all','recent','h2h','venue','range'])assert.deepEqual(d[k],standalone[k],k);
 for(const k of ['advancedUsage','adaptiveUsageWeighting','lineConsistency','alternateReferences','opportunityVolume','opponentAdjustment','roleScope'])assert.deepEqual(s[k],d[k],k);
 assert.equal(s.roleScope.historicalTeam,last.team);assert.equal(s.roleScope.historicalGoalieRole,opts.role==='GOALIE'?(last.goalieRole??null):null);
 assert.equal(s.roleScope.upcomingRoleConfirmed,false);
 const mismatch=opts.role==='GOALIE'&&opts.goalieRole!==null&&opts.goalieRole!==last.goalieRole;
 assert.equal(s.warnings.includes('REQUESTED_GOALIE_ROLE_DIFFERS_FROM_LATEST_HISTORY'),mismatch);
 if(mismatch){assert.ok(q.missing.includes('REQUESTED_GOALIE_ROLE_DIFFERS_FROM_LATEST_HISTORY'));assert.equal(d.opponentAdjustment.baseline,null);}
 let start=own.length-1;while(start>0&&same(own[start-1],last))start--;
 const current=own.slice(start);
 assert.equal(s.history.all.games,own.length);assert.equal(s.history.currentRole.games,current.length);
 assert.equal(s.advancedUsage.current.games,current.length);assert.equal(s.lineConsistency.current.games,current.length);assert.equal(s.usage.roleBoundaryDetected,start>0);
 if(current.length<5){assert.equal(s.alternateReferences.baseline,null);assert.equal(s.advancedUsage.current.status,'INSUFFICIENT_SAMPLE');}
 else{assert.equal(s.alternateReferences.baseline.sample,current.length);assert.equal(s.alternateReferences.baseline.value,current.reduce((sum,r)=>sum+r.stats[opts.stat],0)/current.length);}
 if(s.alternateReferences.status==='OBSERVED_CONFLICT')assert.ok(q.flags.includes('NHL_DEEP_DIVE_OBSERVED_CONFLICT'));
 if(s.alternateReferences.status==='EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT')assert.ok(q.flags.includes('NHL_DEEP_DIVE_EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT'));
 for(const k of ['overProbability','underProbability']){assert.equal(s[k],null);assert.equal(q[k],null);}
 assert.equal(q.projection_enabled,false);assert.equal(q.adjustedRange,null);assert.equal(s.productionEnabled,false);assert.equal(s.independentEvidence,false);
 assert.equal(s.ranges.predictiveRange,null);assert.equal(s.ranges.calibrationEvidence.selectedMethod,null);assert.equal(s.ranges.calibrationEvidence.independentValidation,false);
 assert.equal(q.evidenceDependence.combinedScore,null);assert.equal(q.evidenceDependence.independentMethods,false);
 assert.deepEqual(JSON.parse(JSON.stringify(s)),s);
 return s;
}
function audit(rows){
 const selected=select(rows),results={};
 for(const {target,prior,last,depth,cohort} of selected)for(const stat of fields[target.role]){
  const center=prior.reduce((sum,r)=>sum+r.stats[stat],0)/prior.length;
  const opts={playerKey:target.playerKey,role:target.role,stat,line:Math.floor(center)+.5,asOf:target.date,opponent:target.opp,goalieRole:target.role==='GOALIE'?last.goalieRole:null};
  const q=run(rows.filter(r=>r.date<opts.asOf),opts),s=verify(q,prior,opts);
  const b=results[target.role+':'+stat]??={reports:0,deep:0,sparse:0,roleBoundary:0,currentRoleReady:0,observedConflict:0,conditionalReference:0};
  b.reports++;b.deep+=Number(cohort==='DEEP');b.sparse+=Number(cohort==='SPARSE');b.roleBoundary+=Number(s.usage.roleBoundaryDetected);b.currentRoleReady+=Number(depth>=5);
  b.observedConflict+=Number(s.alternateReferences.status==='OBSERVED_CONFLICT');b.conditionalReference+=Number(s.alternateReferences.references.some(r=>r.kind==='CONDITIONAL'));
 }
 assert.equal(Object.keys(results).length,11);assert.ok(Object.values(results).every(r=>r.deep===2&&r.sparse===1));
 return {status:'BOUNDED_DEEP_DIVE_INTEGRATION_AUDIT',results,cohort:selected.map(c=>({playerKey:c.target.playerKey,role:c.target.role,depth:c.depth,group:c.cohort})),productionEnabled:false,independentValidation:false,limitations:['Bounded historical integration cohort, not independent predictive validation.','No browser or live feed validation.','Synthetic prop lines; no verified market history.']};
}
module.exports={audit,verify,select};
