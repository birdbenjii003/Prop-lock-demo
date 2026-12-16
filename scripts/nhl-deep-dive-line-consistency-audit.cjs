'use strict';
const assert=require('node:assert/strict');
const {fields}=require('./nhl-history-foundation.cjs');
const {lineConsistency}=require('./nhl-deep-dive-line-consistency.cjs');
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-9);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const median=a=>{const b=[...a].sort((x,y)=>x-y);return (b[Math.floor((b.length-1)/2)]+b[Math.ceil((b.length-1)/2)])/2;};
function audit(rows){
 const groups=new Map(),results={};
 for(const r of rows){const k=r.playerKey+':'+r.role,a=groups.get(k)??[];a.push(r);groups.set(k,a);}
 for(const [role,stats] of Object.entries(fields))for(const stat of stats)results[role+':'+stat]={players:0,cases:0,ready:0,withheld:0,pushCases:0,opponentReady:0,venueReady:0,workloadReady:0,recentChangeReady:0};
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||String(x.gameId).localeCompare(String(y.gameId)));
  const target=a.at(-1),prior=a.filter(r=>r.date<target.date),last=prior.at(-1);if(!last)continue;
  let start=prior.length-1;while(start>0&&['team','position','goalieRole','role'].every(k=>prior[start-1][k]===last[k]))start--;
  const own=prior.slice(start);
  for(const stat of fields[target.role]){
   const b=results[target.role+':'+stat];b.players++;
   // Exercise both integer pushes and half-unit lines without using the target outcome.
   const center=Math.floor(mean(prior.map(r=>r.stats[stat])));
   for(const line of [center,center+.5]){
    const opts={stat,line,opponent:target.opp},q=lineConsistency(prior,opts);
    assert.notEqual(q.status,'HISTORY_CONFLICT');assert.equal(q.productionEnabled,false);assert.equal(q.overProbability,null);assert.equal(q.underProbability,null);assert.equal(q.independentEvidence,false);
    assert.equal(q.roleBoundaryDetected,start>0);assert.equal(q.line,line);
    function check(s,rs){
     const n=rs.length,v=rs.map(r=>r.stats[stat]);assert.equal(s.games,n);assert.equal(s.status,n>=5?'OBSERVED':'INSUFFICIENT_SAMPLE');
     if(n<5){for(const k of ['mean','median','standardDeviation','medianAbsoluteDeviation','zeroGames','distribution','lineComparison'])assert.equal(s[k],null);return;}
     const avg=mean(v),med=median(v);near(s.mean,avg);near(s.median,med);near(s.standardDeviation,Math.sqrt(mean(v.map(x=>(x-avg)**2))));near(s.medianAbsoluteDeviation,median(v.map(x=>Math.abs(x-med))));
     assert.equal(s.zeroGames,v.filter(x=>x===0).length);
     const expected=[...new Set(v)].sort((x,y)=>x-y).map(value=>({value,count:v.filter(x=>x===value).length,frequency:v.filter(x=>x===value).length/n}));
     assert.deepEqual(s.distribution,expected);near(s.distribution.reduce((z,x)=>z+x.frequency,0),1);
     const c=s.lineComparison,m=v.map(x=>x-line),up=m.filter(x=>x>0),down=m.filter(x=>x<0),push=m.filter(x=>x===0).length,close=m.filter(x=>Math.abs(x)<=1).length;
     assert.equal(c.above,up.length);assert.equal(c.below,down.length);assert.equal(c.push,push);near(c.aboveFrequency,up.length/n);near(c.belowFrequency,down.length/n);near(c.pushFrequency,push/n);near(c.meanMargin,avg-line);
     if(up.length)near(c.averageAboveMargin,mean(up));else assert.equal(c.averageAboveMargin,null);
     if(down.length)near(c.averageBelowMargin,mean(down));else assert.equal(c.averageBelowMargin,null);
     assert.equal(c.withinOneUnit,close);near(c.withinOneUnitFrequency,close/n);
     const sides=m.map(x=>x>0?'ABOVE':x<0?'BELOW':'PUSH');
     const runs=[];for(const side of sides){if(runs.at(-1)?.side===side)runs.at(-1).length++;else runs.push({side,length:1});}
     assert.deepEqual(c.currentStreak,runs.at(-1));
     for(const side of ['ABOVE','BELOW','PUSH'])assert.equal(c.longestStreak[side],Math.max(0,...runs.filter(r=>r.side===side).map(r=>r.length)));
    }
    check(q.all,prior);check(q.current,own);check(q.recent5,own.slice(-5));check(q.recent10,own.slice(-10));check(q.previous5,own.slice(-10,-5));
    check(q.opponent,own.filter(r=>String(r.opp)===String(target.opp)));
    for(const side of ['home','away'])check(q.venue[side],own.filter(r=>r.venueSide===side));
    if(own.length<5)assert.deepEqual(q.workloadBands,[]);else{
     const c=mean(own.slice(-5).map(r=>r.seconds)),tests={LOW:r=>r.seconds<c*.8,COMPARABLE:r=>r.seconds>=c*.8&&r.seconds<=c*1.2,HIGH:r=>r.seconds>c*1.2};
     assert.equal(q.workloadBands.length,3);assert.equal(q.workloadBands.reduce((z,x)=>z+x.games,0),own.length);
     for(const band of q.workloadBands)check(band,own.filter(tests[band.id]));
    }
    if(q.recent5.lineComparison&&q.previous5.lineComparison){near(q.recentChange.aboveFrequencyDelta,q.recent5.lineComparison.aboveFrequency-q.previous5.lineComparison.aboveFrequency);near(q.recentChange.meanMarginDelta,q.recent5.lineComparison.meanMargin-q.previous5.lineComparison.meanMargin);}else assert.equal(q.recentChange,null);
    assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
    b.cases++;b.ready+=Number(q.status==='DESCRIPTIVE_CONSISTENCY_READY');b.withheld+=Number(q.status!=='DESCRIPTIVE_CONSISTENCY_READY');b.pushCases+=Number((q.current.lineComparison?.push??0)>0);b.opponentReady+=Number(q.opponent.status==='OBSERVED');b.venueReady+=Object.values(q.venue).filter(s=>s.status==='OBSERVED').length;b.workloadReady+=q.workloadBands.filter(s=>s.status==='OBSERVED').length;b.recentChangeReady+=Number(q.recentChange!==null);
   }
  }
 }
 assert.equal(Object.keys(results).length,11);
 assert.ok(Object.values(results).every(b=>b.players>0&&b.cases===2*b.players&&b.ready>0&&b.withheld>0&&b.ready+b.withheld===b.cases));
 return {status:'LINE_CONSISTENCY_INTEGRITY_AUDIT',results,productionEnabled:false,calibrated:false,limitations:['One chronological cutoff per player-role, two synthetic lines derived from prior history.','Historical distributions and streaks are descriptive, not forecasts.']};
}
module.exports={audit};
