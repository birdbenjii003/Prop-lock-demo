'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildCases,fitCalibration,measure,audit}=require('../scripts/prop-lock-nba-prediction-audit.cjs');
const start=Date.parse('2025-01-01T00:00:00Z'),date=d=>new Date(start+d*86400000).toISOString().slice(0,10);
const split={calibrationStart:date(12),holdoutStart:date(32),endExclusive:date(47)};
const row=(p,d)=>({playerId:String(p+1),name:'Fixture '+p,gameId:String(d*10+Math.floor(p/5)+1),date:date(d),team:'ATL',opponent:'BOS',completed:true,minutes:20+(d+p)%15,points:10+(d*7+p*3)%30,rebounds:(d+p)%10,assists:(d*3+p)%8,threes:2,steals:(d+p)%3,blocks:(d+p)%2,turnovers:(d+p)%5});
const rows=Array.from({length:25},(_,p)=>Array.from({length:50},(_,d)=>row(p,d))).flat();
const points=x=>x.cases.filter(r=>r.stat==='Points');
test('walk-forward cases derive estimates and synthetic thresholds strictly from earlier appearances',()=>{
 const a=points(buildCases(rows,split));
 assert.ok(a.length>0);for(const r of a){assert.ok(r.priorThrough<r.date);assert.equal(r.line%1,.5);assert.ok(r.rawProbability>0&&r.rawProbability<1);}
 const original=a.find(r=>r.playerKey==='nba:1'&&r.date===split.holdoutStart);
 const changed=rows.map(r=>r.playerId==='1'&&r.date===split.holdoutStart?{...r,points:180,minutes:47}:r);
 const other=points(buildCases(changed,split)).find(r=>r.playerKey==='nba:1'&&r.date===split.holdoutStart);
 for(const k of ['baseline','usageEstimate','line','rawProbability','priorThrough'])assert.equal(other[k],original[k]);
 assert.notEqual(other.actual,original.actual);
 // Later rows cannot change any prior case, even when duplicate game IDs appear.
 const future={...row(0,49),gameId:rows[0].gameId};
 assert.deepEqual(buildCases([...rows.filter(r=>r.date<split.endExclusive),future],split),buildCases(rows,split));
});
test('frozen calibration never observes holdout results, compares Brier on the same subset, and handles sparse bins',()=>{
 const a=points(buildCases(rows,split)),fit=fitCalibration(a);
 const changed=a.map(r=>r.phase==='HOLDOUT'?{...r,actual:100,outcome:1}:r);
 assert.deepEqual(fitCalibration(changed),fit);
 const out=measure(a,fit);
 assert.ok(out.cases>100);assert.ok(out.interval);assert.ok(out.probabilities.pairedCases>0);assert.ok(out.probabilities.pairedCases<=out.cases);
 const matched=a.filter(r=>r.phase==='HOLDOUT'&&fit.bins[Math.min(4,Math.floor(r.rawProbability*5))].probability!==null);
 const brier=(xs,p)=>xs.reduce((sum,r)=>sum+(p(r)-r.outcome)**2,0)/xs.length;
 assert.equal(out.probabilities.pairedRawBrier,brier(matched,r=>r.rawProbability));
 assert.equal(out.probabilities.pairedCalibratedBrier,brier(matched,r=>fit.bins[Math.min(4,Math.floor(r.rawProbability*5))].probability));
 const sparse=fitCalibration(a.filter(r=>r.playerKey==='nba:1'));
 assert.equal(sparse.width,null);assert.ok(sparse.bins.every(b=>b.probability===null));assert.equal(measure(a,sparse).probabilities.pairedCalibratedBrier,null);
});
test('team changes, long gaps, ambiguous dates, duplicate games and nonparticipation are not silently evaluated',()=>{
 const single=rows.filter(r=>r.playerId==='1');
 const changed=single.map(r=>r.date>=date(32)?{...r,team:'NYK'}:r);
 const p=points(buildCases(changed,split));
 assert.ok(p.some(r=>r.date===date(42)));assert.ok(!p.some(r=>r.date>=date(32)&&r.date<date(42)));
 const duplicate={...row(0,30),gameId:'99999'};
 assert.ok(!points(buildCases([...single,duplicate],split)).some(r=>r.date>=date(30)&&r.date<=date(39)));
 const gap=single.filter(r=>r.date<date(15)).concat(single.filter(r=>r.date>=date(32)).map(r=>({...r,date:new Date(Date.parse(r.date)+60*86400000).toISOString().slice(0,10)})));
 const later={...split,endExclusive:date(120)};
 assert.ok(!points(buildCases(gap,later)).some(r=>r.date>=date(92)&&r.date<date(102)));
 const result=buildCases([...single,{...row(0,33)},{...row(0,34),gameId:'99988',minutes:0}],split);
 assert.equal(result.issues.duplicate,1);assert.equal(result.issues.nonparticipation,1);assert.ok(!points(result).some(r=>r.date===date(33)));
});
test('benchmark emits aggregate stat diagnostics only and never authorizes production predictions',()=>{
 const result=audit(rows,split);assert.equal(result.status,'HISTORICAL_BENCHMARK_MEASURED');assert.equal(result.statResults.length,11);
 assert.equal(result.projection_enabled,false);assert.equal(result.calibrationVerified,false);assert.equal(result.marketLineVerified,false);assert.equal(result.livePredictionEnabled,false);
 assert.ok(!JSON.stringify(result).includes('Fixture'));assert.ok(!JSON.stringify(result).includes('nba:'));
 assert.ok(result.statResults.every(x=>x.holdout.cases>100));
 assert.equal(audit([],split).status,'INSUFFICIENT_BENCHMARK_COVERAGE');
 assert.throws(()=>audit(rows,{...split,holdoutStart:split.calibrationStart}),/INVALID_AUDIT_INPUT/);
});
