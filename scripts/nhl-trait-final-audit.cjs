'use strict';
const assert=require('node:assert/strict');
const {complete}=require('./nhl-trait-expanded.cjs');
const {fields}=require('./nhl-history-foundation.cjs');
const {opponentFoundation}=require('./nhl-trait-opponent-foundation.cjs');
const {detailedProfile}=require('./nhl-trait-detailed-profile.cjs');
const {opponentProfile}=require('./nhl-trait-opponent-profile.cjs');
const {comparablePlayers,cohort}=require('./nhl-trait-comparable-players.cjs');
const {matchupTime}=require('./nhl-trait-matchup-time.cjs');
const {productionDrivers}=require('./nhl-trait-production-drivers.cjs');
const {adaptiveWeighting}=require('./nhl-trait-adaptive-weighting.cjs');
const {traitConflicts}=require('./nhl-trait-conflicts.cjs');
const {traitSummary}=require('./nhl-trait-summary.cjs');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8,`Mismatch: ${a} vs ${b}`);
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const key=r=>r.playerKey+':'+r.gameId;
function audit(rows,{stride=8,expandedStride=4}={}){
 assert.ok(Number.isInteger(stride)&&stride>=1);
 assert.ok(Number.isInteger(expandedStride)&&expandedStride>=1);
 const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)||a.playerKey.localeCompare(b.playerKey));
 assert.equal(new Set(ordered.map(key)).size,ordered.length);
 const results={},groups=new Map(),past={SKATER:[],GOALIE:[]},seen={SKATER:0,GOALIE:0},tested={SKATER:0,GOALIE:0};
 const checkSample=(s,a,line)=>{
  assert.equal(s.appearances,a.length);assert.equal(s.players,new Set(a.map(r=>r.playerKey)).size);assert.equal(s.games,new Set(a.map(r=>r.gameId)).size);
  const enough=s.appearances>=15&&s.players>=5&&s.games>=5;
  if(!enough){assert.equal(s.production,null);assert.equal(s.lineComparison,null);return;}
  assert.equal(s.production.n,a.length);near(s.production.mean,mean(a.map(r=>r.value)));
  assert.deepEqual(s.lineComparison,{above:a.filter(r=>r.value>line).length,below:a.filter(r=>r.value<line).length,push:a.filter(r=>r.value===line).length});
 };
 for(let i=0;i<ordered.length;){
  let j=i+1;while(j<ordered.length&&ordered[j].date===ordered[i].date)j++;
  const asOf=ordered[i].date,day=ordered.slice(i,j),lookup=new Map([...past.SKATER,...past.GOALIE].map(r=>[key(r),r]));
  for(const target of day){
   const role=target.role,prior=groups.get(target.playerKey+':'+role)||[];
   if(!prior.length)continue;
   const goalieRole=role==='GOALIE'?prior.at(-1).goalieRole:null;
   if(role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))continue;
   const own=role==='GOALIE'?prior.filter(r=>r.goalieRole===goalieRole):prior;
   if(seen[role]++%stride!==0)continue;
   tested[role]++;
   assert.ok(own.every(r=>r.date<asOf));
   const opponent=target.opp,position=own.at(-1).position,playerKey=target.playerKey,relevant=past[role];
   const p=detailedProfile(own,{role,asOf,goalieRole});
   for(const stat of fields[role]){
    const line=Math.floor(mean(own.map(r=>r.stats[stat])))+.5,opts={role,stat,line,asOf,playerKey,opponent,goalieRole,position};
    const o=opponentProfile(relevant,opts),c=comparablePlayers(own,relevant,opts),m=matchupTime(own,relevant,opts),d=productionDrivers(m,opts),w=adaptiveWeighting(m,opts);
    const t={detailedProfile:p,opponentProfile:o,comparablePlayers:c,matchupTime:m,productionDrivers:d,adaptiveWeighting:w};
    t.opponentFoundation=opponentFoundation(relevant,opts);
    const expanded=(tested[role]-1)%expandedStride===0;
    if(expanded)complete(t,own,relevant,{...opts,gameDate:asOf,requestedVenue:target.venueSide==='home'||target.venueSide==='away'?target.venueSide:null});
    t.conflictAnalysis=traitConflicts(t,line);const q=traitSummary(t,opts);
    for(const a of [p,o,c,m,d,w,t.conflictAnalysis,q]){assert.equal(a.productionEnabled,false);assert.equal(a.adjustment,null);}
    assert.equal(q.independentEvidence,false);assert.equal(q.overProbability,null);assert.equal(q.underProbability,null);assert.equal(q.ranges.predictiveRange,null);assert.equal(q.weighting.selectedMethod,null);assert.equal(q.player.verifiedTacticalTraits,false);assert.equal(q.drivers.causalEffectVerified,false);
    assert.equal(q.comparablePool.matchedPlayers,c.peers.length);assert.equal(q.comparablePool.examples.length,Math.min(5,c.peers.length));
    assert.ok(c.peers.every(r=>r.playerKey!==playerKey&&r.distance>=0&&r.distance<=1));
    const matched=m.matches;
    assert.equal(q.historicalMatchup.matchedAppearances,matched.length);
    assert.equal(new Set(matched.map(key)).size,matched.length);
    for(const r of matched){
     const g=lookup.get(key(r));assert.ok(g);assert.equal(g.opp,opponent);assert.equal(g.date,r.date);assert.ok(r.date<asOf&&r.playerKey!==playerKey);assert.equal(r.value,g.stats[stat]);assert.ok(r.distance>=0&&r.distance<=1);
     const prev=groups.get(r.playerKey+':'+role)||[];
     const prof=cohort(prev,{...opts,asOf:r.date});assert.ok(prof);assert.equal(prof.games,r.priorGames);assert.deepEqual(prof.metrics,r.priorMetrics);near(r.baseline,prof.metrics.propRate*prof.metrics.minutes/60);
    }
    if(m.sample){checkSample(m.sample,matched,line);checkSample(m.fullProfile,matched.filter(r=>r.evidenceLevel==='ALL_SELECTED_METRICS'),line);checkSample(m.partialProfile,matched.filter(r=>r.evidenceLevel==='PARTIAL_PROFILE'),line);}
    if(o.against){
     const a=relevant.filter(r=>r.playerKey!==playerKey&&(role==='SKATER'?r.position===position:r.goalieRole===goalieRole)).map(r=>({...r,value:r.stats[stat]}));
     checkSample(o.against,a.filter(r=>r.opp===opponent),line);checkSample(o.other,a.filter(r=>r.opp!==opponent),line);
    }
    if(d.production){near(d.production.totalDelta,d.production.workloadDelta+d.production.rateDelta);near(d.production.observed,m.sample.production.mean);near(d.production.baseline,m.sample.meanBaseline);}
    if(d.conversion)near(d.conversion.observedConvertedPerAppearance-d.conversion.priorConvertedPerAppearance,d.conversion.shotVolumeDelta+d.conversion.conversionDelta);
    for(const z of Object.values(w.methods??{})){
     if(!z)continue;
     assert.ok(z.effectiveAppearances<=matched.length+1e-8);assert.ok(z.effectivePlayers<=m.sample.players+1e-8);assert.ok(z.effectiveGames<=m.sample.games+1e-8);
     if(z.mean!==null){assert.ok(z.mean>=Math.min(...matched.map(r=>r.value))-1e-8&&z.mean<=Math.max(...matched.map(r=>r.value))+1e-8);near(z.lineComparison.above+z.lineComparison.below+z.lineComparison.push,1);}
     else assert.equal(z.status,'CONCENTRATED_WEIGHT');
    }
    for(const r of t.conflictAnalysis.refs){assert.ok(r.appearances>=15&&r.players>=5&&r.games>=5);assert.ok(Number.isFinite(r.value));}
    for(const f of t.conflictAnalysis.flags){const a=f.references.map(id=>t.conflictAnalysis.refs.find(r=>r.id===id));assert.ok(a.every(Boolean));assert.deepEqual(a.map(r=>r.side).sort(),['ABOVE','BELOW']);}
    assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
    const b=results[role+':'+stat]??={cases:0,ready:0,insufficient:0,playerProfile:0,opponentProfile:0,comparablePool:0,matchedSample:0,conversion:0,weightedReference:0,conflicts:0};
    const diag=m.diagnostics;
    assert.equal(diag.evaluated,diag.priorProfileUnavailable+diag.roleOrTeamBoundary+diag.eligible);
    assert.equal(diag.eligible,diag.strictMatched+diag.strictRejected);
    assert.equal(diag.strictMatched,matched.length);
    const counts=b.diagnostics??={evaluated:0,priorProfileUnavailable:0,roleOrTeamBoundary:0,eligible:0,strictMatched:0,strictRejected:0,conversionEligible:0,conversionMissingPriorEfficiency:0,conversionInvalidObserved:0,broaderOnly:0,outsideTolerance:{},optionalMissing:{},missingRequired:{}};
    for(const [k,v] of Object.entries(diag)){if(typeof v==='number')counts[k]+=v;else for(const [metric,n] of Object.entries(v))counts[k][metric]=(counts[k][metric]??0)+n;}
    if(m.broader){assert.equal(m.broader.additionalMatches.length,diag.broaderOnly);assert.equal(new Set([...matched,...m.broader.additionalMatches].map(key)).size,matched.length+diag.broaderOnly);checkSample(m.broader.additionalSample,m.broader.additionalMatches,line);checkSample(m.broader.combinedSample,[...matched,...m.broader.additionalMatches],line);}
    b.broaderReady=(b.broaderReady??0)+Number(Boolean(m.broader?.combinedSample.production));
    b.opponentEvidenceReady=(b.opponentEvidenceReady??0)+Number(t.opponentFoundation.status==='OPPONENT_EVIDENCE_AVAILABLE');
    if(expanded){
     const e=b.expanded??={cases:0,similarReady:0,competitionReady:0,calendarObserved:0,environmentObserved:0,combinedObserved:0,interactionReady:0,resistanceClassified:0,lifecycleClassified:0,patternsTested:0,reliabilityTested:0,reliabilityCounts:{},missingMetadata:{}};
     e.cases++;
     for(const k of ['similarOpponents','competitionAdjusted','calendarTraits','environmentalTraits','combinedTraits','resistance','lifecycle','patternDiscovery','reliability']){
      assert.equal(t[k].productionEnabled,false);assert.equal(t[k].adjustment,null);assert.equal(t[k].probability,null);assert.equal(t[k].independentEvidence,false);
      assert.deepEqual(q[k],t[k]);
     }
     const s=t.similarOpponents;
     assert.ok(s.similarTeams.every(r=>r.team!==opponent&&r.distance>=0&&r.distance<=1));
     if(s.fitCutoff)assert.ok(s.fitCutoff<asOf);
     e.similarReady+=Number(Boolean(s.matched?.production));
     const ca=t.competitionAdjusted;
     if(ca.all?.delta!=null){near(ca.all.actual-ca.all.expected,ca.all.delta);near(ca.all.delta,ca.all.workloadDelta+ca.all.rateDelta);e.competitionReady++;}
     for(const k of ['calendarTraits','environmentalTraits','combinedTraits']){
      for(const scope of ['player','ownTeam','opponent']){
       const g=t[k][scope];if(!g)continue;
       for(const z of g.traits){
        const a=k==='combinedTraits'?z.cells.both:z.matched,other=k==='combinedTraits'?z.comparison:z.other;
        assert.equal(a.appearances+other.appearances+(z.unknownAppearances??0),g.appearances);
        if(z.delta!==null){near(z.delta,a.production.mean-other.production.mean);e[k==='calendarTraits'?'calendarObserved':k==='environmentalTraits'?'environmentObserved':'combinedObserved']++;}
        if(k==='combinedTraits'){
         assert.equal(Object.values(z.cells).reduce((n,v)=>n+v.appearances,0)+z.unknownAppearances,g.appearances);
         if(z.interactionContrast!==null){near(z.interactionContrast,z.cells.both.production.mean-z.cells.firstOnly.production.mean-z.cells.secondOnly.production.mean+z.cells.neither.production.mean);e.interactionReady++;}
        }
       }
      }
     }
     const rs=t.resistance;
     e.resistanceClassified+=Number(!['UNCONFIRMED','MIXED_OR_NEUTRAL'].includes(rs.classification));
     for(const scope of ['player','ownTeam','opponent']){
      const g=t.lifecycle[scope];if(!g)continue;
      if(g.cutoff)assert.ok(g.cutoff<asOf);
      for(const z of g.traits){
       if(z.change!==null){near(z.change,z.later.delta-z.earlier.delta);e.lifecycleClassified++;}
       else assert.equal(z.classification,'UNCONFIRMED');
      }
     }
     const pd=t.patternDiscovery,rel=t.reliability;
     assert.equal(pd.counts.tested,pd.patterns.length);assert.equal(pd.counts.observed+pd.counts.insufficient,pd.counts.tested);
     assert.equal(rel.tested,rel.results.length);assert.equal(Object.values(rel.counts).reduce((n,v)=>n+v,0),rel.tested);
     assert.equal(rel.multipleTestingControlled,false);
     const combinedCount=['player','ownTeam','opponent'].reduce((n,k)=>n+(t.combinedTraits[k]?.traits.length??0),0);
     assert.equal(rel.tested,pd.counts.tested+combinedCount);
     assert.ok(rel.results.every(z=>z.predictiveWeight===null&&z.pValue===null&&z.adjustedPValue===null));
     e.patternsTested+=pd.counts.tested;e.reliabilityTested+=rel.tested;
     for(const [k,v] of Object.entries(rel.counts))e.reliabilityCounts[k]=(e.reliabilityCounts[k]??0)+v;
     for(const k of pd.missing)e.missingMetadata[k]=(e.missingMetadata[k]??0)+1;
    }
    b.cases++;b.ready+=Number(q.status==='DESCRIPTIVE_TRAIT_RESEARCH_READY');b.insufficient+=Number(q.status!=='DESCRIPTIVE_TRAIT_RESEARCH_READY');b.playerProfile+=Number(p.status==='DESCRIPTIVE_TRAIT_PROFILE');b.opponentProfile+=Number(o.status==='DESCRIPTIVE_OPPONENT_PROFILE');b.comparablePool+=Number(c.status==='DESCRIPTIVE_COMPARABLE_POOL');b.matchedSample+=Number(Boolean(m.sample?.production));b.conversion+=Number(Boolean(d.conversion));b.weightedReference+=Number(Object.values(w.methods??{}).some(z=>z?.mean!=null));b.conflicts+=Number(t.conflictAnalysis.flags.length>0);
   }
  }
  for(const r of day){const k=r.playerKey+':'+r.role;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);past[r.role].push(r);}
  i=j;
 }
 return {status:'DESCRIPTIVE_TRAIT_INTEGRATION_AUDIT',sampling:{strategy:'EVERY_NTH_ELIGIBLE_APPEARANCE_BY_ROLE_CHRONOLOGICAL',stride,expandedStride,expandedEffectiveStride:stride*expandedStride,eligible:seen,tested},results,productionEnabled:false,independentValidation:false,marketLinesVerified:false,liveSourcesVerified:false};
}
module.exports={audit};
