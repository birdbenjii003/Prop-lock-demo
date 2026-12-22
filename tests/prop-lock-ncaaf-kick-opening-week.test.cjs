'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scoreboards,OPENING,WEEKDAYS,ALL}=require('../scripts/prop-lock-ncaaf-kick-opening-week.cjs');
test('opening and weekday schedule bounded to retained 2025 season',()=>{
 assert.deepEqual(OPENING,['2025-08-30']);assert.equal(new Set(ALL).size,ALL.length);assert.ok(WEEKDAYS.length<=14);assert.ok(ALL.every(d=>d.startsWith('2025-')));
});
test('offline cannot fetch; explicit date scope rejects unknown dates',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kick-opening-'));
 try{const a=await scoreboards(dir,OPENING,{fetcher:()=>{throw Error('FETCH_FORBIDDEN');}});assert.equal(a.requests,0);assert.deepEqual(a.games,[]);await assert.rejects(scoreboards(dir,['2026-01-01'],{collect:true}),/DATE_OUTSIDE/);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
