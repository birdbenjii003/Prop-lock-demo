'use strict';
const assert=require('node:assert/strict');
const {deepDive,fields}=require('./nhl-research.cjs');
function audit(rows){
 const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const groups=new Map(),results={};
 for(let i=0;i<ordered.length;){
  let j=i+1;while(j<ordered.length&&ordered[j].date===ordered[i].date)j++;
  for(const target of ordered.slice(i,j)){
   const prior=groups.get(target.playerKey+':'+target.role)||[];
   const goalieRole=prior.at(-1)?.goalieRole;
   if(target.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))continue;
   const own=target.role==='GOALIE'?prior.filter(r=>r.goalieRole===goalieRole):prior;
   if(!own.length)continue;
   assert.ok(own.every(r=>r.date<target.date));
   for(const stat of fields[target.role]){
    const values=own.map(r=>r.stats[stat]),avg=values.reduce((s,v)=>s+v,0)/values.length,line=Math.floor(avg)+.5;
    const d=deepDive(own,stat,line,target.opp),s=d.researchSummary,h=s.history.all;
    assert.equal(h.games,own.length);assert.equal(h.average,avg);
    assert.equal(h.lineComparison.above,values.filter(v=>v>line).length);
    assert.equal(h.lineComparison.below,values.filter(v=>v<line).length);
    assert.equal(h.lineComparison.push,values.filter(v=>v===line).length);
    assert.equal(s.matchup.allRoles.games,own.filter(r=>r.opp===target.opp).length);
    assert.equal(s.productionEnabled,false);assert.equal(s.overProbability,null);assert.equal(s.underProbability,null);
    assert.equal(s.ranges.predictiveRange,null);assert.equal(s.independentEvidence,false);
    assert.deepEqual(JSON.parse(JSON.stringify(s)),s);
    assert.ok(s.estimates.observed.every(r=>r.kind==='OBSERVED'&&r.games>=5));
    assert.ok(s.estimates.experimental.every(r=>r.kind==='EXPERIMENTAL'));
    if(own.length<5){assert.equal(s.status,'INSUFFICIENT_HISTORY');assert.equal(s.ranges.observedRange,null);}
    else {assert.equal(s.status,'DESCRIPTIVE_RESEARCH_READY');assert.equal(s.ranges.observedRange.low,d.range.low);assert.equal(s.ranges.observedRange.high,d.range.high);}
    const b=results[target.role+':'+stat]??={cases:0,ready:0,insufficient:0,conflicts:0,limitedMatchup:0,roleBoundaries:0};
    b.cases++;b.ready+=Number(own.length>=5);b.insufficient+=Number(own.length<5);b.conflicts+=Number(s.conflicts.status==='OBSERVED_CONFLICT');b.limitedMatchup+=Number(s.warnings.includes('LIMITED_OR_UNAVAILABLE_MATCHUP'));b.roleBoundaries+=Number(s.usage.roleBoundaryDetected);
   }
  }
  for(const r of ordered.slice(i,j)){const k=r.playerKey+':'+r.role;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
  i=j;
 }
 return {status:'DESCRIPTIVE_INTEGRATION_AUDIT',results,productionEnabled:false,independentValidation:false,marketLinesVerified:false};
}
module.exports={audit};
