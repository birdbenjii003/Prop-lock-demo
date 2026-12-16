'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {opponentAdjustment}=require('./nhl-deep-dive-opponent-adjustment.cjs');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-9);
const order=(a,b)=>a.date.localeCompare(b.date)||String(a.gameId).localeCompare(String(b.gameId));
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
function audit(rows){
 const groups={SKATER:new Map(),GOALIE:new Map()},results={};
 for(const r of rows){const m=groups[r.role];if(!m)continue;const a=m.get(r.playerKey)??[];a.push(r);m.set(r.playerKey,a);}
 for(const [role,stats] of Object.entries(fields)){
  const m=groups[role];for(const a of m.values())a.sort(order);
  const candidates=[...m.values()].filter(a=>a.length>=2).sort((a,b)=>b.length-a.length||a[0].playerKey.localeCompare(b[0].playerKey));
  const eligible=candidates.filter(a=>role==='SKATER'?['C','L','R','D'].includes(a.at(-2).position):['STARTER','RELIEVER'].includes(a.at(-2).goalieRole));
  // Bounded deterministic sample, including sparse histories and multiple teams.
  const selected=[],teams=new Set();
  for(const a of eligible){const t=a.at(-1).team;if(teams.has(t))continue;teams.add(t);selected.push(a);if(selected.length>=16)break;}
  for(const a of eligible.slice(-8))if(!selected.includes(a))selected.push(a);
  assert.ok(selected.length>=8);
  for(const stat of stats){
   const b={cases:0,ready:0,withheld:0,directReady:0,peerReady:0,peerAppearances:0,directAppearances:0,cutoffChecks:0};
   for(const a of selected){
    const target=a.at(-1),asOf=target.date,prior=a.filter(r=>r.date<asOf),last=prior.at(-1);if(!last)continue;
    const opts={role,stat,opponent:target.opp,asOf,goalieRole:role==='GOALIE'?last.goalieRole:null};
    const peers=new Map([...m].filter(([key])=>key!==last.playerKey));
    const q=opponentAdjustment(a,peers,opts);
    assert.equal(q.productionEnabled,false);assert.equal(q.projection,null);assert.equal(q.experimentalReference,null);assert.equal(q.independentEvidence,false);
    const truncated=new Map([...peers].map(([k,v])=>[k,v.filter(r=>r.date<asOf)]));
    assert.deepEqual(q,opponentAdjustment(prior,truncated,opts),'Future evidence changed result');
    assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
    b.cases++;b.cutoffChecks++;
    if(q.baseline===null){assert.equal(q.direct,null);assert.equal(q.peer,null);b.withheld++;continue;}
    let start=prior.length-1;while(start>0&&['team','position','goalieRole','role'].every(k=>prior[start-1][k]===last[k]))start--;
    const recent=prior.slice(start).slice(-10),sec=recent.reduce((s,r)=>s+r.seconds,0),total=recent.reduce((s,r)=>s+r.stats[stat],0);
    assert.equal(q.baseline.games,recent.length);near(q.baseline.minutes,sec/60/recent.length);near(q.baseline.rate,total*3600/sec);near(q.baseline.production,total/recent.length);
    const expected={direct:[],peer:[]};
    for(const [kind,lists] of [['direct',[prior]],['peer',[...truncated.values()]]]){
     for(const list of lists)for(let i=0;i<list.length;i++){
      const g=list[i];if(kind==='direct'&&i<start)continue;
      if(g.role!==role||g.position!==last.position||String(g.opp)!==String(opts.opponent)||(role==='GOALIE'&&g.goalieRole!==opts.goalieRole))continue;
      const before=list.slice(0,i).filter(r=>r.date<g.date);let j=before.length;
      while(j>0&&before.length-j<10&&['team','position','goalieRole','role'].every(k=>before[j-1][k]===g[k]))j--;
      const h=before.slice(j);if(h.length<5)continue;
      const seconds=h.reduce((s,r)=>s+r.seconds,0),production=h.reduce((s,r)=>s+r.stats[stat],0),m0=seconds/60/h.length,r0=production*3600/seconds;
      if(kind==='peer'&&(Math.abs(m0-q.baseline.minutes)>Math.max(2,q.baseline.minutes*.25)||Math.abs(r0-q.baseline.rate)>Math.max(.5,q.baseline.rate*.3)))continue;
      const m1=g.seconds/60,r1=g.stats[stat]*3600/g.seconds;
      expected[kind].push({player:g.playerKey,game:g.gameId,minutesDelta:m1-m0,rateDelta:r1-r0,productionDelta:g.stats[stat]-production/h.length,workloadContribution:(m1-m0)*(r1+r0)/120,rateContribution:(r1-r0)*(m1+m0)/120});
     }
    }
    for(const kind of ['direct','peer']){
     const x=q[kind],e=expected[kind],players=new Set(e.map(r=>r.player)),games=new Set(e.map(r=>r.game));
     assert.equal(x.appearances,e.length);assert.equal(x.players,players.size);assert.equal(x.games,games.size);
     const ready=kind==='direct'?e.length>=5&&games.size>=5:e.length>=15&&players.size>=5&&games.size>=5;
     assert.equal(x.status,ready?'OBSERVED_CONTRAST':'INSUFFICIENT_SAMPLE');
     if(!ready){assert.equal(x.delta,null);continue;}
     for(const k of ['minutesDelta','rateDelta','productionDelta','workloadContribution','rateContribution'])near(x.delta[k],mean([...players].map(p=>mean(e.filter(r=>r.player===p).map(r=>r[k])))));
     near(x.delta.workloadContribution+x.delta.rateContribution,x.delta.productionDelta);
    }
    const ready=!!(q.direct.delta||q.peer.delta);
    assert.equal(q.status,ready?'DESCRIPTIVE_OPPONENT_EVIDENCE':'INSUFFICIENT_OPPONENT_EVIDENCE');
    b.ready+=Number(ready);b.withheld+=Number(!ready);b.directReady+=Number(!!q.direct.delta);b.peerReady+=Number(!!q.peer.delta);b.directAppearances+=q.direct.appearances;b.peerAppearances+=q.peer.appearances;
   }
   assert.ok(b.cases>0&&b.ready+b.withheld===b.cases&&b.cutoffChecks===b.cases);
   results[role+':'+stat]=b;
  }
 }
 assert.equal(Object.keys(results).length,11);
 return {status:'OPPONENT_ADJUSTMENT_INTEGRITY_AUDIT',results,productionEnabled:false,calibrated:false,limitations:['Bounded deterministic player cohort, not exhaustive.','Chronological arithmetic and evidence-gate audit, not a predictive backtest.']};
}
module.exports={audit};
