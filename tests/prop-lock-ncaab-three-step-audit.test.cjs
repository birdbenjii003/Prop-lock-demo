'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildReplay,summarize}=require('../scripts/prop-lock-ncaab-three-step-audit.cjs');
const split={calibrationStart:'2026-12-07',holdoutStart:'2026-12-10',endExclusive:'2026-12-16'};
const rows=Array.from({length:14},(_,i)=>Array.from({length:8},(_,j)=>({sport:'NCAAB',provider:'ESPN',playerId:String(j+1),playerKey:'ncaab:espn:'+(j+1),name:'Fixture',gameId:String(i*10+j+1),date:'2026-12-'+String(i+1).padStart(2,'0'),team:String(j+1),opponent:'99',completed:true,minutes:25,points:10+i%3,rebounds:3,assists:2,threes:1,steals:1,blocks:0,turnovers:2}))).flat();
test('target and same-date results cannot influence estimates or peer features for that date',()=>{
 const date='2026-12-10',pick=a=>buildReplay(a,split).filter(r=>r.date===date).map(({actual,...r})=>r);
 const before=pick(rows),after=pick(rows.map(r=>r.date>=date?{...r,points:80,minutes:35}:r));assert.ok(before.length);assert.deepEqual(before,after);
 assert.ok(before.every(r=>r.priorThrough<date&&(!r.trait.latestDate||r.trait.latestDate<date)));
});
test('team change resets history and duplicate source appearances fail closed',()=>{
 const moved=rows.map(r=>r.playerId==='1'&&r.date>='2026-12-10'?{...r,team:'101'}:r);
 assert.equal(buildReplay(moved,split).filter(r=>r.playerKey==='ncaab:espn:1'&&r.date==='2026-12-10').length,0);
 assert.throws(()=>buildReplay([...rows,rows[0]],split),/INVALID_RETAINED_HISTORY/);
});
test('limited samples cannot produce selected models or passed metrics',()=>{
 const r=summarize(buildReplay(rows,split));assert.equal(r.length,11);assert.ok(r.every(x=>x.status==='INSUFFICIENT_REPLAY_COVERAGE'&&x.selectedOnCalibration===null&&x.holdoutMAE===null));
});
