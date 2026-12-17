'use strict';
const assert=require('node:assert/strict');
const {schedule,normalize,profiles}=require('./ncaab-history-foundation.cjs');
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
async function pilot({date,fetcher=fetch,now=Date.now()}={}){
 assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date&&Date.parse(date)<now-86400000,'Use a past completed calendar date');
 let requests=0;
 async function get(url){
  if(++requests>5)throw Error('REQUEST_BUDGET');
  const r=await fetcher(url,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});
  if(!r.ok)throw Error('HTTP_'+r.status);
  const reader=r.body?.getReader();if(!reader)throw Error('BODY_MISSING');
  let bytes=0,body='';const decoder=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  return JSON.parse(body);
 }
 const board=schedule(await get(BASE+'scoreboard?groups=50&limit=100&dates='+date.replaceAll('-','')),{date,now});
 assert.equal(board.status,'DESCRIPTIVE_SCHEDULE',board.reason);
 const selected=[],teams=new Set();
 for(const g of [...board.games].sort((a,b)=>a.id.localeCompare(b.id))){if(teams.has(g.home)||teams.has(g.away))continue;selected.push(g);teams.add(g.home);teams.add(g.away);if(selected.length===4)break;}
 const results=[],rows=[];
 for(const g of selected){
  try{
   const raw=await get(BASE+'summary?event='+g.id);const q=normalize(raw,g,{now});
   results.push({gameId:g.id,status:q.status,reason:q.reason??null,periods:q.periods??null,coverage:q.coverage??null,withheld:q.withheld??[],diagnostic:q.diagnostic??null,playerKeys:raw?.boxscore?.players?.map(t=>t.statistics?.map(s=>s.keys))??null});
   if(q.status==='NORMALIZED_BOX_SCORE')rows.push(...q.rows);
  }catch(e){results.push({gameId:g.id,status:'UNAVAILABLE',reason:String(e.message).slice(0,100)});if(['HTTP_429','HTTP_403'].includes(e.message))break;}
 }
 const p=profiles(rows),result={status:'NCAAB_BOUNDED_SOURCE_PILOT',date,requests,events:board.events,eligibleGames:board.games.length,scheduleWithheld:board.withheld,selected:selected.length,normalized:results.filter(x=>x.status==='NORMALIZED_BOX_SCORE').length,teams:teams.size,acceptedRows:rows.length,profileCount:p.profiles?.length??0,statTypes:new Set((p.profiles??[]).map(x=>x.stat)).size,results,completeCoverageVerified:false,productionEnabled:false};
 console.log('NCAAB_SOURCE_PILOT',JSON.stringify(result));
 assert.equal(selected.length,4,'Four distinct-team final games required');assert.equal(result.normalized,4,'Source normalization incomplete: inspect diagnostics');assert.equal(p.status,'NORMALIZED_HISTORY');assert.equal(result.statTypes,11);assert.ok(requests<=5);
 return result;
}
if(require.main===module)pilot({date:process.env.NCAAB_PILOT_DATE||'2025-11-10'}).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={pilot};
