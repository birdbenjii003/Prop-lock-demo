'use strict';
// Isolate rejected query parameters; no full game downloads, no normalized promotion.
const fs=require('node:fs'),path=require('node:path');
const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs');
const {inspect}=require('./nhl-relief-goalie-source-probe.cjs');
function url(limit,filter){
 const u=new URL('https://api.nhle.com/stats/rest/en/goalie/summary');
 const q={isAggregate:'false',isGame:'true',start:'0',limit:String(limit),cayenneExp:'seasonId=20252026 and gameTypeId=2'};
 if(filter)q.factCayenneExp=filter;
 u.search=new URLSearchParams(q).toString();return u;
}
async function run(){
 let requests=0;const attempts=[];
 async function fetchReport(n,filter){
  if(++requests>3)throw Error('PROBE_BUDGET');
  const r=await fetch(url(n,filter),{redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!r.ok){attempts.push({filter:filter??null,limit:n,status:r.status});return null;}
  const s=await r.text();if(Buffer.byteLength(s)>2000000)throw Error('RESPONSE_LIMIT');
  const x=JSON.parse(s);attempts.push({filter:filter??null,limit:n,status:r.status,total:x.total,received:x.data?.length??null,fields:Object.keys(x.data?.[0]??{}).sort(),gameId:x.data?.[0]?.gameId??null,gamesStarted:x.data?.[0]?.gamesStarted??null});return x;
 }
 const first=await fetchReport(5,null);
 let q=null,raw=null;
 if(first&&Array.isArray(first.data)&&first.data.length&&first.data.every(x=>Number.isSafeInteger(x.gameId))){
  raw=await fetchReport(100,'gamesPlayed>=1 and gamesStarted=0');
  if(raw&&raw.total>raw.data?.length&&raw.total<=500)raw=await fetchReport(raw.total,'gamesPlayed>=1 and gamesStarted=0');
  if(!raw)raw=null;
  if(raw){
   const dir='.nhl-cache',names=fs.readdirSync(dir),read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
   const games=mergeSchedules(names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n)).map(read)).filter(g=>names.includes('game-'+g.gameId+'.json')).slice(0,384);
   if(games.length!==384)throw Error('RETAINED_384_GAME_CACHE_REQUIRED');
   const c=new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')])),x=await collectBatch(games,c,()=>{throw Error('NO_BOX_DOWNLOAD');},0,true);
   if(x.failures.length||x.completed.length+x.partial.length!==games.length)throw Error('RETAINED_SCOPE_CONFLICT');
   q=inspect(raw,x.rows,games);
  }
 }
 const report={contract:'nhl-relief-query-probe-v2',attempts,requests,comparison:q,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,oddsRequests:0};
 console.log('NHL_RELIEF_QUERY_PROBE',JSON.stringify(report));
 fs.mkdirSync('.nhl-relief-evidence',{recursive:true});fs.writeFileSync('.nhl-relief-evidence/query-v2.json',JSON.stringify({report,raw}));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});module.exports={url};
