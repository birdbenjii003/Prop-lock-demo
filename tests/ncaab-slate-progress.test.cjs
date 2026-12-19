'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const p=require('../scripts/ncaab-slate-progress.cjs');
const date='2026-12-19',now=Date.parse(date+'T15:00:00Z');
function fixture(t){const d=fs.mkdtempSync(path.join(os.tmpdir(),'ncaab-progress-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return d;}
test('persist reservations and actual spend, cap batches across reruns',t=>{
 const dir=fixture(t),s=p.load(dir,date);assert.equal(p.reserve(s,now).budget,32);p.save(dir,s);
 const resumed=p.load(dir,date);assert.equal(resumed.used,32);assert.equal(p.reserve(resumed,now).budget,32);assert.equal(p.reserve(resumed,now).reason,'DAILY_BUDGET_EXHAUSTED');p.settle(resumed,20);assert.equal(resumed.used,52);p.save(dir,resumed);assert.equal(p.load(dir,date).used,52);
});
test('skip completed events, permit only one retry for incomplete event',t=>{
 const d=fixture(t),s=p.load(d,date);p.begin(s,'100');p.finish(s,'100',true);assert.equal(p.eligible(s,'100'),false);
 p.begin(s,'101');p.finish(s,'101',false);assert.equal(p.eligible(s,'101'),true);p.begin(s,'101');p.finish(s,'101',false);assert.equal(p.eligible(s,'101'),false);
 p.save(d,s);assert.equal(p.eligible(p.load(d,date),'100'),false);
});
test('roll date without losing cross-midnight rate limit cooldown',t=>{
 const d=fixture(t),s=p.load(d,date);const late=Date.parse('2026-12-20T04:00:00Z');p.reserve(s,late);p.begin(s,'100');p.throttle(s,late);p.save(d,s);
 const next=p.load(d,'2026-12-20');assert.equal(next.used,0);assert.equal(p.eligible(next,'100'),true);assert.equal(p.reserve(next,late+3600000).reason,'RATE_LIMIT_COOLDOWN');assert.equal(p.reserve(next,late+p.COOLDOWN).allowed,true);
});
test('corrupt or future ledger fails closed',t=>{
 const d=fixture(t);fs.writeFileSync(path.join(d,'slate-progress-v1.json'),'{}');assert.throws(()=>p.load(d,date),/INVALID_SLATE_PROGRESS/);
 const s=p.load(fixture(t),'2026-12-20');p.save(d,s);assert.throws(()=>p.load(d,date),/SLATE_PROGRESS_FUTURE_DATE/);
});
