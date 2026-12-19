'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const LIMIT=64,BATCH=32,COOLDOWN=6*3600000;
function fresh(date){return {version:1,date,used:0,cooldownUntil:0,events:{}};}
function valid(s){return s?.version===1&&typeof s.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&Number.isSafeInteger(s.used)&&s.used>=0&&s.used<=LIMIT&&Number.isSafeInteger(s.cooldownUntil)&&s.cooldownUntil>=0&&s.events&&typeof s.events==='object'&&!Array.isArray(s.events)&&Object.entries(s.events).every(([k,v])=>/^[1-9]\d*$/.test(k)&&Number.isInteger(v.attempts)&&v.attempts>=1&&v.attempts<=2&&typeof v.complete==='boolean');}
function load(dir,date){
 const file=path.join(dir,'slate-progress-v1.json');
 if(!fs.existsSync(file))return fresh(date);
 const s=JSON.parse(fs.readFileSync(file,'utf8'));assert.ok(valid(s),'INVALID_SLATE_PROGRESS');
 assert.ok(s.date<=date,'SLATE_PROGRESS_FUTURE_DATE');
 return s.date===date?s:{...fresh(date),cooldownUntil:s.cooldownUntil};
}
function save(dir,s){
 assert.ok(valid(s),'INVALID_SLATE_PROGRESS');fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,'slate-progress-v1.json');fs.writeFileSync(file+'.tmp',JSON.stringify(s));fs.renameSync(file+'.tmp',file);
}
function reserve(s,now){
 if(s.cooldownUntil>now)return {allowed:false,reason:'RATE_LIMIT_COOLDOWN',budget:0};
 // Do not begin a new two-matchup run with insufficient capacity.
 if(LIMIT-s.used<BATCH)return {allowed:false,reason:'DAILY_BUDGET_EXHAUSTED',budget:0};
 s.used+=BATCH;return {allowed:true,budget:BATCH};
}
function settle(s,used,budget=BATCH){assert.ok(Number.isInteger(used)&&used>=0&&used<=budget&&s.used>=budget);s.used-=budget-used;}
function eligible(s,gameId){const e=s.events[gameId];return !e||(!e.complete&&e.attempts<2);}
function begin(s,gameId){assert.ok(/^[1-9]\d*$/.test(gameId)&&eligible(s,gameId));s.events[gameId]={attempts:(s.events[gameId]?.attempts??0)+1,complete:false};}
function finish(s,gameId,complete){assert.ok(s.events[gameId]&&typeof complete==='boolean');s.events[gameId].complete=complete;}
function throttle(s,now){s.cooldownUntil=Math.max(s.cooldownUntil,now+COOLDOWN);}
module.exports={LIMIT,BATCH,COOLDOWN,load,save,reserve,settle,eligible,begin,finish,throttle};
