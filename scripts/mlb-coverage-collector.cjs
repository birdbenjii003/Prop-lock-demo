'use strict';
const {normalize}=require('./mlb-history-foundation.cjs');
const TEAMS=[108,109,110,111,112,113,114,115,116,117,118,119,120,121,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,158];
async function collect(games,{load,cache=new Map(),limit=24}={}){
 if(!Array.isArray(games)||typeof load!=='function'||!Number.isInteger(limit)||limit<0||limit>24||new Set(games.map(g=>g.gameId)).size!==games.length)throw Error('Invalid collection inputs');
 if(games.some(g=>!Number.isSafeInteger(g.gameId)||g.gameId<=0||!TEAMS.includes(g.home)||!TEAMS.includes(g.away)||g.home===g.away))throw Error('Invalid team or game identity');
 const counts=Object.fromEntries(TEAMS.map(t=>[t,0])),accepted=[],withheld=[],completed=[],missing=[],failures=[];
 let requests=0,reused=0;
 const pending=[];
 function accept(g,raw){
  const x=normalize(raw,g);
  for(const t of [g.home,g.away])for(const role of ['BATTER','PITCHER'])if(!x.rows.some(r=>r.team===String(t)&&r.role===role))throw Error('Incomplete team role evidence');
  counts[g.home]++;counts[g.away]++;completed.push(g.gameId);accepted.push(...x.rows);withheld.push(...x.withheld.map(w=>({...w,gameId:g.gameId})));
 }
 for(const g of games){
  const entry=cache.get(g.gameId);
  if(entry&&entry.game?.date===g.date&&entry.game.home===g.home&&entry.game.away===g.away&&entry.game.gameId===g.gameId){
   try{accept(g,entry.raw);reused++;continue;}catch(e){cache.delete(g.gameId);}
  }
  pending.push(g);
 }
 while(pending.length&&requests<limit){
  const score=g=>(counts[g.home]===0?1000:0)+(counts[g.away]===0?1000:0)-counts[g.home]-counts[g.away];
  pending.sort((a,b)=>score(b)-score(a)||a.date.localeCompare(b.date)||a.gameId-b.gameId);
  const g=pending.shift();requests++;
  try{const raw=await load(g);accept(g,raw);cache.set(g.gameId,{game:g,raw});}catch(e){failures.push({gameId:g.gameId,reason:String(e.message||e).slice(0,200)});}
 }
 const done=new Set(completed);
 for(const g of games)if(!done.has(g.gameId))missing.push(g.gameId);
 if(new Set(accepted.map(r=>[r.playerKey,r.gameId,r.role].join(':'))).size!==accepted.length)throw Error('Duplicate collected rows');
 const depth=new Map();
 for(const r of accepted){const key=r.playerKey+':'+r.role;depth.set(key,(depth.get(key)||0)+1);}
 return {rows:accepted,withheld,completed,missing,failures,requests,reused,teamGames:counts,teamsCovered:TEAMS.filter(t=>counts[t]>0).length,playerRoleDepth:Object.fromEntries([5,10,20].map(n=>[n,[...depth.values()].filter(v=>v>=n).length])),observedScheduleFullyCollected:missing.length===0&&games.length>0,seasonCompletenessVerified:false};
}
module.exports={collect,TEAMS};
