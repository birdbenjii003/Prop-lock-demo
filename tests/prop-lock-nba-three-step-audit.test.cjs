'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildReplay,select,audit}=require('../scripts/prop-lock-nba-three-step-audit.cjs');
const {buildCases}=require('../scripts/prop-lock-nba-prediction-audit.cjs');
const {nbaDeepDive}=require('../scripts/nba-deep-dive.js');
const {nbaHistoryFoundation}=require('../scripts/nba-history-foundation.js');
const start=Date.parse('2025-01-01T00:00:00Z'),date=d=>new Date(start+d*86400000).toISOString().slice(0,10);
const split={calibrationStart:date(12),holdoutStart:date(32),endExclusive:date(45)};
const row=(p,d)=>({playerId:String(p+1),name:'Fixture '+p,gameId:String(d*10+Math.floor(p/5)+1),date:date(d),team:'ATL',opponent:'BOS',completed:true,minutes:29+(d+p)%3,points:18+(d+p)%5,rebounds:4+(d+p)%3,assists:3+(d+p)%3,threes:2,steals:1,blocks:1,turnovers:2});
const rows=Array.from({length:25},(_,p)=>Array.from({length:48},(_,d)=>row(p,d))).flat();
const key=r=>[r.stat,r.playerKey,r.gameId].join('|');
test('three-step replay uses identical baseline cohort and existing Deep Dive references',()=>{
 const replay=buildReplay(rows,split).cases,base=buildCases(rows,split).cases,lookup=new Map(base.map(r=>[key(r),r]));
 assert.equal(replay.length,base.length);
 for(const r of replay){const b=lookup.get(key(r));assert.ok(b);assert.equal(r.baseline,b.baseline);assert.ok(r.priorThrough<r.date);assert.ok(r.trait.latestDate===null||r.trait.latestDate<r.date);}
 const selected=replay.find(r=>r.stat==='Points'&&r.playerKey==='nba:1'&&r.date===split.holdoutStart);
 const p=nbaHistoryFoundation(rows).profiles.find(p=>p.stat==='Points'&&p.playerKey==='nba:1');
 const ref=nbaDeepDive(p,20,{opponent:'BOS',asOf:selected.date});
 assert.equal(selected.deep,ref.historical);assert.ok(selected.scenarioGapSample>=3);assert.ok(selected.trait.eligible);
 assert.equal(selected.threeStep,Math.max(0,selected.deepScenario+.5*selected.trait.cases/(selected.trait.cases+30)*selected.trait.delta));
});
test('same-day or future outcomes and target minutes never affect that day\'s features',()=>{
 const dateOf=split.holdoutStart,pick=x=>x.cases.filter(r=>r.stat==='Points'&&r.date===dateOf).sort((a,b)=>a.playerKey.localeCompare(b.playerKey));
 const a=pick(buildReplay(rows,split)),b=pick(buildReplay(rows.map(r=>r.date===dateOf?{...r,points:180,minutes:47}:r),split));
 assert.equal(a.length,b.length);
 for(let i=0;i<a.length;i++){assert.notEqual(a[i].actual,b[i].actual);for(const k of ['baseline','deep','scenario','deepScenario','threeStep','trait','scenarioGapSample','rate36'])assert.deepEqual(a[i][k],b[i][k]);}
 const future={...row(0,47),gameId:rows[0].gameId};
 assert.deepEqual(buildReplay([...rows.filter(r=>r.date<split.endExclusive),future],split),buildReplay(rows,split));
});
test('missing peers fall back without invented adjustment; team and date boundaries remain strict',()=>{
 const one=rows.filter(r=>r.playerId==='1'),r=buildReplay(one,split).cases;
 assert.ok(r.length);assert.ok(r.every(v=>!v.trait.eligible&&v.trait.delta===null&&v.threeStep===v.deepScenario));
 const changed=one.map(v=>v.date>=date(32)?{...v,team:'NYK'}:v);
 assert.ok(buildReplay(changed,split).cases.every(v=>v.date<date(32)||v.date>=date(42)));
 const sameDate={...row(0,30),gameId:'99999'};
 assert.ok(buildReplay([...one,sameDate],split).cases.every(v=>v.date<date(30)||v.date>date(40)));
});
test('calibration selection is frozen and published diagnostics are aggregate only',()=>{
 const a=audit(rows,split);assert.equal(a.status,'THREE_STEP_REPLAY_MEASURED');assert.equal(a.results.length,11);
 const b=audit(rows.map(r=>r.date>=split.holdoutStart?{...r,points:180,minutes:47}:r),split);
 for(let i=0;i<a.results.length;i++){assert.equal(a.results[i].selectedOnCalibration,b.results[i].selectedOnCalibration);assert.deepEqual(a.results[i].calibrationMAE,b.results[i].calibrationMAE);}
 assert.equal(select([{actual:1,baseline:1,deep:1,deepScenario:1,threeStep:1}]),'baseline');
 for(const s of a.results){assert.ok(s.traitCoveredCases<=s.developmentCases);assert.ok(s.scenarioGapCoveredCases<=s.developmentCases);assert.equal(s.selectedDevelopmentMAE,s.developmentMAE[s.selectedOnCalibration]);}
 assert.equal(a.independentHoldout,false);for(const k of ['projection_enabled','livePredictionEnabled','marketLineVerified','calibrationVerified'])assert.equal(a[k],false);
 assert.ok(!JSON.stringify(a).includes('nba:'));assert.equal(audit([],split).status,'INSUFFICIENT_REPLAY_COVERAGE');
});
