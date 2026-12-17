'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {lineConsistency}=require('./nhl-deep-dive-line-consistency.cjs');
const {adaptiveUsageWeighting}=require('./nhl-deep-dive-adaptive-usage-weighting.cjs');
const {opponentAdjustment}=require('./nhl-deep-dive-opponent-adjustment.cjs');
const {alternateReferences}=require('./nhl-deep-dive-alternate-references.cjs');
const order=(a,b)=>a.date.localeCompare(b.date)||String(a.gameId).localeCompare(String(b.gameId));
const side=(v,l)=>v>l?'ABOVE':v<l?'BELOW':'AT_LINE';
function verify(d,line){
 const q=alternateReferences(d,{line}),c=d.lineConsistency,a=d.adaptiveUsageWeighting,o=d.opponentAdjustment;
 const expected=new Map(),missing=[];
 function add(id,value,kind,sample,source='PLAYER_HISTORY'){
  if(!Number.isFinite(value)||value<0){missing.push(id);return;}
  expected.set(id,{id,value,kind,sample,source,side:side(value,line),margin:value===line?0:value-line});
 }
 for(const [id,s] of [['currentRole',c.current],['allHistory',c.all],['recent5',c.recent5],['recent10',c.recent10],['directOpponent',c.opponent],['comparableWorkload',c.workloadBands?.find(b=>b.id==='COMPARABLE')]])
  add(id,s?.status==='OBSERVED'?s.mean:null,'OBSERVED',s?.games??0);
 add('median',c.current?.status==='OBSERVED'?c.current.median:null,'OBSERVED',c.current?.games??0);
 for(const id of ['adaptiveRecency','adaptiveWorkload','adaptiveUsageRate'])add(id,a.estimates?.[id],'EXPERIMENTAL',a.evidence?.currentGames??0);
 for(const kind of ['direct','peer']){
  const x=o?.[kind],ready=x?.status==='OBSERVED_CONTRAST'&&Number.isFinite(o.baseline?.production)&&Number.isFinite(x.delta?.productionDelta);
  add(kind+'OpponentConditional',ready?Math.max(0,o.baseline.production+x.delta.productionDelta):null,'CONDITIONAL',x?.appearances,'OPPONENT_CONTRAST');
  assert.equal(q.context.some(r=>r.code===(kind==='direct'?'DIRECT_OPPONENT_CONTRAST':'PEER_OPPONENT_CONTRAST')),!!ready);
 }
 assert.equal(q.references.length,expected.size);assert.equal(new Set(q.references.map(r=>r.id)).size,expected.size);
 for(const r of q.references){const {reason,...actual}=r;assert.ok(reason);assert.deepEqual(actual,expected.get(r.id));assert.ok(r.sample>=5);}
 assert.deepEqual([...q.missing].sort(),missing.sort());
 const obs=[...expected.values()].filter(r=>r.kind==='OBSERVED'),above=[...expected.values()].filter(r=>r.side==='ABOVE'),below=[...expected.values()].filter(r=>r.side==='BELOW');
 const expectedPairs=new Map();
 for(const x of above)for(const y of below)expectedPairs.set([x.id,y.id].sort().join(':'),{kind:x.kind==='OBSERVED'&&y.kind==='OBSERVED'?'OBSERVED':'EXPERIMENTAL_OR_CONDITIONAL',gap:Math.abs(x.value-y.value)});
 assert.equal(q.conflicts.length,expectedPairs.size);
 const pairIds=new Set();
 for(const conflict of q.conflicts){const {references,...rest}=conflict,key=[...references].sort().join(':');assert.ok(!pairIds.has(key));pairIds.add(key);assert.deepEqual(rest,expectedPairs.get(key));}
 const base=expected.get('currentRole');
 assert.deepEqual(q.baseline,q.references.find(r=>r.id==='currentRole')??null);
 assert.deepEqual(q.context.find(r=>r.code==='RECENT_LINE_CHANGE')??null,c.recentChange?{code:'RECENT_LINE_CHANGE',...c.recentChange}:null);
 assert.deepEqual(q.context.find(r=>r.code==='USAGE_CHANGE')??null,Number.isFinite(a.evidence?.usageChange)?{code:'USAGE_CHANGE',fraction:a.evidence.usageChange}:null);
 const participating=new Set(q.conflicts.flatMap(r=>r.references));
 const alternatives=[...expected.values()].filter(r=>base&&base.side!=='AT_LINE'?r.id!==base.id&&r.side!=='AT_LINE'&&r.side!==base.side:participating.has(r.id));
 assert.deepEqual(q.alternatives,alternatives.map(r=>q.references.find(x=>x.id===r.id)));
 assert.deepEqual(q.referenceSpan,obs.length?{low:Math.min(...obs.map(r=>r.value)),high:Math.max(...obs.map(r=>r.value)),kind:'OBSERVED_REFERENCE_SPAN_NOT_PREDICTION_INTERVAL'}:null);
 assert.equal(q.status,obs.length<2?'INSUFFICIENT_OBSERVED_EVIDENCE':[...expectedPairs.values()].some(r=>r.kind==='OBSERVED')?'OBSERVED_CONFLICT':expectedPairs.size?'EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT':'NO_DETECTED_CONFLICT');
 for(const k of ['projection','probability','selectedModel'])assert.equal(q[k],null);
 assert.equal(q.productionEnabled,false);assert.equal(q.independentEvidence,false);
 assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
 return q;
}
function audit(rows){
 const groups={SKATER:new Map(),GOALIE:new Map()},results={};
 for(const r of rows){const m=groups[r.role];if(!m)continue;const list=m.get(r.playerKey)??[];list.push(r);m.set(r.playerKey,list);}
 for(const [role,stats] of Object.entries(fields)){
  const m=groups[role];for(const a of m.values())a.sort(order);
  const candidates=[...m.values()].filter(a=>a.length>=2).sort((a,b)=>b.length-a.length||a[0].playerKey.localeCompare(b[0].playerKey));
  const selected=[],teams=new Set();
  for(const a of candidates){const t=a.at(-1).team;if(teams.has(t))continue;teams.add(t);selected.push(a);if(selected.length>=16)break;}
  for(const a of candidates.slice(-8))if(!selected.includes(a))selected.push(a);
  assert.ok(selected.length>=8);
  for(const stat of stats){
   const b={players:0,cases:0,observedConflict:0,experimentalOrConditional:0,noConflict:0,insufficient:0,directConditional:0,peerConditional:0,baselineAtLine:0,cutoffChecks:0};
   for(const history of selected){
    const target=history.at(-1),prior=history.filter(r=>r.date<target.date),last=prior.at(-1);if(!last)continue;
    const opts={role,stat,opponent:target.opp,asOf:target.date,goalieRole:role==='GOALIE'?last.goalieRole:null};
    const peerHistory=new Map([...m].filter(([key])=>key!==last.playerKey)),priorPeers=new Map([...peerHistory].map(([key,v])=>[key,v.filter(r=>r.date<target.date)]));
    const o=opponentAdjustment(history,peerHistory,opts),a=adaptiveUsageWeighting(history,{stat,asOf:target.date});
    assert.deepEqual(o,opponentAdjustment(prior,priorPeers,opts));assert.deepEqual(a,adaptiveUsageWeighting(prior,{stat}));
    const center=Math.floor(prior.reduce((sum,r)=>sum+r.stats[stat],0)/prior.length),current=lineConsistency(prior,{stat,opponent:target.opp}).current?.mean;
    const lines=[...new Set([center,center+.5,...(Number.isFinite(current)?[current]:[])])];
    b.players++;b.cutoffChecks++;
    for(const line of lines){
     const q=verify({lineConsistency:lineConsistency(prior,{stat,line,opponent:target.opp}),adaptiveUsageWeighting:a,opponentAdjustment:o},line);
     b.cases++;b.observedConflict+=Number(q.status==='OBSERVED_CONFLICT');b.experimentalOrConditional+=Number(q.status==='EXPERIMENTAL_OR_CONDITIONAL_DISAGREEMENT');b.noConflict+=Number(q.status==='NO_DETECTED_CONFLICT');b.insufficient+=Number(q.status==='INSUFFICIENT_OBSERVED_EVIDENCE');b.directConditional+=Number(q.references.some(r=>r.id==='directOpponentConditional'));b.peerConditional+=Number(q.references.some(r=>r.id==='peerOpponentConditional'));b.baselineAtLine+=Number(q.baseline?.side==='AT_LINE');
    }
   }
   assert.ok(b.players>0&&b.cases>=2*b.players&&b.cutoffChecks===b.players);
   assert.equal(b.cases,b.observedConflict+b.experimentalOrConditional+b.noConflict+b.insufficient);
   results[role+':'+stat]=b;
  }
 }
 assert.equal(Object.keys(results).length,11);
 return {status:'ALTERNATE_REFERENCE_INTEGRITY_AUDIT',results,productionEnabled:false,calibrated:false,limitations:['Bounded deterministic cohort, one chronological cutoff per player-role; synthetic integer, half-unit and baseline lines.','Checks evidence routing and conflict arithmetic, not predictive accuracy.']};
}
module.exports={audit,verify};
