'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {select,recover,TARGET,MAX_REQUESTS}=require('../scripts/multisport-mlb-recovery.cjs');
test('recovery selects exactly 22 chronological target-team games within fixed budget',()=>{
 const games=Array.from({length:24},(_,i)=>({gameId:100+i,date:'2026-08-'+String(i+1).padStart(2,'0'),home:i%2?147:111,away:i%2?111:147})).reverse();
 const chosen=select([{gameId:999,date:'2026-08-01',home:111,away:112},...games]);
 assert.equal(chosen.length,TARGET);assert.equal(chosen[0].gameId,100);assert.equal(chosen.at(-1).gameId,121);assert.equal(MAX_REQUESTS,TARGET+1);
 assert.throws(()=>select(games.slice(0,2)),/Insufficient/);
});
test('failed provider response stops before a cache is saved',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pl-recovery-')),file=path.join(dir,'history.json');let calls=0;
 try{await assert.rejects(recover(file,{fetcher:async()=>{calls++;return new Response('',{status:503});}}),/503/);assert.equal(calls,1);assert.equal(fs.existsSync(file),false);}finally{fs.rmSync(dir,{recursive:true,force:true});}
});
