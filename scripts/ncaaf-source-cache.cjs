'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {schedule,inspect}=require('./ncaaf-source-foundation.cjs');
const BASE='https://site.api.espn.com/apis/site/v2/sports/football/college-football/';
const DATES=['2025-09-06','2025-09-13','2025-09-20','2025-09-27','2025-10-04','2025-10-11'];
function select(games,target){
 const byTeam=new Map();for(const g of games)for(const t of [g.home,g.away]){const a=byTeam.get(t)??[];a.push(g);byTeam.set(t,a);}
 const anchors=[...byTeam].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0])).slice(0,10),selected=new Map();
 for(let i=0;i<DATES.length&&selected.size<target;i++)for(const [,a] of anchors){if(a[i])selected.set(a[i].id,a[i]);if(selected.size>=target)break;}
 for(const g of games){if(selected.size>=target)break;selected.set(g.id,g);}
 return [...selected.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
async function collect({dir='.ncaaf-source-cache',dates=DATES,target=36,budget=42,offline=false,selector=select,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 assert.ok(Number.isInteger(target)&&target>0&&target<=100&&Number.isInteger(budget)&&budget>=0&&budget<=110);
 fs.mkdirSync(dir,{recursive:true});let requests=0;const errors=[],games=[],seen=new Set();
 async function get(file,url,validate){
  const p=path.join(dir,file);let raw;const cached=fs.existsSync(p);
  try{
   if(cached)raw=JSON.parse(fs.readFileSync(p,'utf8'));
   else {if(offline||requests>=budget)return null;requests++;const r=await fetcher(url,{signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'});if(!r.ok)throw Error('HTTP_'+r.status);raw=await r.json();await pause(100);}
   const v=validate(raw);if(v.status==='UNAVAILABLE')throw Error(v.reason);
   if(!cached){fs.writeFileSync(p+'.tmp',JSON.stringify(raw));fs.renameSync(p+'.tmp',p);}
   return v;
  }catch(e){errors.push({file,reason:String(e.message).slice(0,150)});return null;}
 }
 for(const asOf of dates){const q=await get('scoreboard-'+asOf+'.json',BASE+'scoreboard?groups=80&limit=100&dates='+asOf.replaceAll('-',''),r=>schedule(r,{asOf,now}));if(q)for(const g of q.games){assert.ok(!seen.has(g.id),'DUPLICATE_SCHEDULE_GAME');seen.add(g.id);games.push(g);}}
 const chosen=selector(games,target),completed=[],schemas=new Map(),teamGames=new Map();let acceptedPlayers=0;
 for(const g of chosen){const q=await get('game-'+g.id+'.json',BASE+'summary?event='+g.id,r=>inspect(r,g,{now}));if(!q)continue;completed.push(g.id);acceptedPlayers+=q.players;for(const t of [g.home,g.away])teamGames.set(t,(teamGames.get(t)??0)+1);
  for(const s of q.signatures){const key=JSON.stringify([s.category,s.keys,s.labels]),v=schemas.get(key)??{category:s.category,keys:s.keys,labels:s.labels,groups:0,valid:0,invalid:0,samples:s.samples};v.groups++;v.valid+=s.valid;v.invalid+=s.invalid;schemas.set(key,v);}
 }
 return {status:completed.length===target?'BOUNDED_SOURCE_READY':'SOURCE_PARTIAL',requests,target,scheduled:games.length,selected:chosen.length,completed:completed.length,teams:teamGames.size,teamsWithFiveGames:[...teamGames.values()].filter(n=>n>=5).length,playerGameIdentities:acceptedPlayers,schemas:[...schemas.values()],errors,normalizedStatsVerified:false,projection_enabled:false,coverageVerified:false};
}
if(require.main===module){const offline=process.env.NCAAF_MODE==='audit';collect({offline,budget:offline?0:42}).then(q=>{console.log('NCAAF_SOURCE_AUDIT',JSON.stringify(q));assert.equal(q.status,'BOUNDED_SOURCE_READY');if(offline)assert.equal(q.requests,0);}).catch(e=>{console.error(e);process.exitCode=1;});}
module.exports={collect,select,DATES};
