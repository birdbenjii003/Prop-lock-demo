'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {workloadScenarios}=require('./nhl-scenario-workload.cjs');
const {environment}=require('./nhl-scenario-environment.cjs');
const {personnel}=require('./nhl-scenario-personnel.cjs');
const {opponentEnvironment}=require('./nhl-scenario-opponent-environment.cjs');
const {interactions}=require('./nhl-scenario-interactions.cjs');
const {scenarioConflicts}=require('./nhl-scenario-conflicts.cjs');
const {liveContext}=require('./nhl-scenario-live-context.cjs');
const {scenarioSummary}=require('./nhl-scenario-summary.cjs');
function audit(rows){
 const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)),groups=new Map(),past=[],results={};
 const checkSample=(s,n)=>{assert.ok(s.games<=n);if(s.games<5){assert.equal(s.production,null);assert.equal(s.lineComparison,null);}else{assert.equal(s.production.n,s.games);assert.equal(s.lineComparison.above+s.lineComparison.below+s.lineComparison.push,s.games);}};
 for(let i=0;i<ordered.length;){
  let j=i+1;while(j<ordered.length&&ordered[j].date===ordered[i].date)j++;
  const teamContext=new Map(),teamRows=new Map(),asOf=ordered[i].date;
  for(const target of ordered.slice(i,j)){
   const prior=groups.get(target.playerKey+':'+target.role)||[],goalieRole=prior.at(-1)?.goalieRole;
   if(target.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))continue;
   const own=target.role==='GOALIE'?prior.filter(r=>r.goalieRole===goalieRole):prior;
   if(!own.length)continue;
   assert.ok(own.every(r=>r.date<asOf));
   const team=own.at(-1).team,opponent=target.opp,role=target.role;
   if(!teamContext.has(opponent))teamContext.set(opponent,opponentEnvironment(past,{opponent,asOf}));
   if(!teamRows.has(team))teamRows.set(team,past.filter(r=>r.team===team&&r.role==='SKATER'));
   for(const stat of fields[role]){
    const line=Math.floor(own.reduce((s,r)=>s+r.stats[stat],0)/own.length)+.5,opts={stat,line,role,opponent,asOf};
    const w=workloadScenarios(own,opts),e=environment(own,opts),p=personnel(own,teamRows.get(team),opts),o=teamContext.get(opponent),k=interactions(own,{...opts,workload:w});
    const s={status:'HISTORICAL_AUDIT',workloadSensitivity:w,environment:e,personnel:p,opponentEnvironment:o,interactions:k};
    s.conflictAnalysis=scenarioConflicts(s,line);
    s.liveContext=liveContext(null,{playerKey:target.playerKey,team,opponent,asOf,role});
    const q=scenarioSummary(s,opts);
    assert.equal(q.productionEnabled,false);assert.equal(q.independentEvidence,false);assert.equal(q.adjustment,null);assert.equal(q.overProbability,null);assert.equal(q.underProbability,null);assert.equal(q.ranges.predictiveRange,null);
    assert.equal(q.liveContext.sourceAuthenticated,false);assert.equal(q.liveContext.upcomingVerified,false);assert.equal(q.liveContext.adjustmentEnabled,false);
    assert.ok(Object.values(q.liveContext.fields).every(f=>f.reportedValue===null&&!f.usableForAdjustment));
    assert.deepEqual(q.personnel.confirmedAbsences,[]);
    assert.equal(q.environment.verifiedTeamRest,false);
    assert.ok(q.environment.windowGames<=20);
    for(const a of e.splits)checkSample(a,e.windowGames);
    for(const a of k.cases){checkSample(a.sample,k.windowGames);checkSample(a.complement,k.windowGames);assert.ok(a.sample.games+a.complement.games<=k.windowGames);}
    for(const t of p.teammates){assert.equal(t.together.games+t.unobserved.games,p.windowGames);assert.equal(t.absenceVerified,false);}
    assert.equal(q.interactions.eligibleCases.length+q.interactions.insufficientCases,k.cases.length);
    assert.ok(q.conflicts.observedReferences.every(r=>r.kind==='OBSERVED'&&r.games>=5));
    assert.ok(q.conflicts.hypotheticalReferences.every(r=>r.kind==='HYPOTHETICAL'&&r.games>=5));
    if(w.games<5){assert.equal(q.status,'INSUFFICIENT_CURRENT_ROLE');assert.equal(w.cases.length,0);}
    else{assert.equal(q.status,'DESCRIPTIVE_SCENARIOS_READY');assert.equal(w.cases.length,3);assert.ok(w.cases.every(c=>Number.isFinite(c.estimate)&&c.estimate===c.minutes*w.ratePerMinute));}
    const b=results[role+':'+stat]??={cases:0,ready:0,insufficient:0,environmentContrast:0,personnelContrast:0,opponentReady:0,jointReady:0,observedDisagreement:0,conditionalSensitivity:0};
    b.cases++;b.ready+=Number(w.games>=5);b.insufficient+=Number(w.games<5);b.environmentContrast+=Number(e.contrasts.length>0);b.personnelContrast+=Number(p.teammates.some(t=>t.contrast));b.opponentReady+=Number(o.status==='DESCRIPTIVE_OPPONENT_ENVIRONMENT');b.jointReady+=Number(q.interactions.eligibleCases.length>0);b.observedDisagreement+=Number(q.conflicts.status==='OBSERVED_DISAGREEMENT');b.conditionalSensitivity+=Number(q.conflicts.status==='CONDITIONAL_SENSITIVITY');
   }
  }
  for(const r of ordered.slice(i,j)){const k=r.playerKey+':'+r.role;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);past.push(r);}
  i=j;
 }
 return {status:'DESCRIPTIVE_SCENARIO_INTEGRATION_AUDIT',results,productionEnabled:false,independentValidation:false,liveSourcesVerified:false,marketLinesVerified:false};
}
module.exports={audit};
