'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DATES,TARGET,readPriorSchedules,expand}=require('../scripts/prop-lock-ncaaf-season-expansion.cjs');
const final={type:{name:'STATUS_FINAL',completed:true}};
function raw(d,i){const id=String(i+1),date=d+'T18:00:00Z',teams=[{homeAway:'home',team:{id:'1'}},{homeAway:'away',team:{id:'2'}}];return {events:[{id,date,status:final,competitions:[{id,date,status:final,competitors:teams}]}]};}
function dir(t){const p=fs.mkdtempSync(path.join(os.tmpdir(),'ncaaf-prior-test-'));t.after(()=>fs.rmSync(p,{recursive:true,force:true}));return p;}
test('approved schedule scope is separate, fixed 2024 dates, cached reads use zero requests',async t=>{
 const p=dir(t);assert.equal(TARGET,64);assert.equal(DATES.length,13);assert(DATES.every(d=>d.startsWith('2024-')));
 for(let i=0;i<DATES.length;i++)fs.writeFileSync(path.join(p,'scoreboard-'+DATES[i]+'.json'),JSON.stringify(raw(DATES[i],i)));
 const a=await readPriorSchedules(p,{fetcher:()=>{throw Error('NETWORK_FORBIDDEN');}});assert.equal(a.requests,0);assert.equal(a.games.length,13);
});
test('missing cache cannot fetch without explicit collection',async t=>{
 const p=dir(t);let calls=0;await assert.rejects(readPriorSchedules(p,{fetcher:()=>{calls++;}}),/PRIOR_SCOREBOARD_NOT_RETAINED/);assert.equal(calls,0);
});
test('collect fetches only missing fixed dates; stops at first error, no retry',async t=>{
 const p=dir(t);let calls=0;
 const fetcher=async url=>{calls++;assert(url.endsWith(DATES[calls-1].replaceAll('-','')));return calls===2?new Response('',{status:429}):new Response(JSON.stringify(raw(DATES[calls-1],calls-1)));};
 await assert.rejects(readPriorSchedules(p,{collect:true,fetcher,pause:async()=>{}}),/HTTP_429/);assert.equal(calls,2);assert.equal(fs.readdirSync(p).length,1);
});
test('cross-season historical cache is protected',async()=>{await assert.rejects(expand({dir:'.ncaaf-source-cache'}),/CURRENT_SEASON_ARCHIVE_PROTECTED/);});
