'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {collect,DATES}=require('./ncaaf-source-cache.cjs'),{schedule}=require('./ncaaf-source-foundation.cjs'),{normalize,STATS}=require('./ncaaf-stat-foundation.cjs');
const EXTENDED=[...DATES,'2025-10-18','2025-10-25','2025-11-01','2025-11-08','2025-11-15','2025-11-22'];
function expandedSelector(existing){
 return (games,target)=>{
  const selected=new Map(games.filter(g=>existing.has(g.id)).map(g=>[g.id,g])),byTeam=new Map();
  assert.ok(selected.size<=target,'CACHED_GAME_COUNT_EXCEEDS_TARGET');
  for(const g of games)for(const t of [g.home,g.away]){const a=byTeam.get(t)??[];a.push(g);byTeam.set(t,a);}
  const count=t=>(byTeam.get(t)??[]).filter(g=>selected.has(g.id)).length;
  // Complete the histories of teams already represented before adding new isolated games.
  const anchors=[...byTeam].filter(([,a])=>a.length>=8).sort((a,b)=>count(b[0])-count(a[0])||b[1].length-a[1].length||a[0].localeCompare(b[0]));
  for(const [t,a] of anchors){if(selected.size>=target)break;for(const g of a){if(selected.size>=target||count(t)>=8)break;selected.set(g.id,g);}}
  for(const g of games){if(selected.size>=target)break;selected.set(g.id,g);}
  return [...selected.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 };
}
function loadNormalized({dir='.ncaaf-source-cache',dates=EXTENDED,now=Date.now()}={}){
 const rows=[],games=[],withheld={},seen=new Set(),gameIds=new Set(),acceptedCategories={};
 for(const d of dates){const p=path.join(dir,'scoreboard-'+d+'.json');if(!fs.existsSync(p))continue;const q=schedule(JSON.parse(fs.readFileSync(p)),{asOf:d,now});assert.equal(q.status,'BOUNDED_SCHEDULE');
  for(const g of q.games){const f=path.join(dir,'game-'+g.id+'.json');if(!fs.existsSync(f))continue;assert.ok(!gameIds.has(g.id));gameIds.add(g.id);const n=normalize(JSON.parse(fs.readFileSync(f)),g,{now});assert.equal(n.status,'NORMALIZED_OBSERVED_STATS',g.id);assert.equal(new Set(n.rows.map(r=>r.team)).size,2,g.id);games.push(g);
   for(const r of n.rows){const key=r.playerKey+':'+r.gameId;assert.ok(!seen.has(key));seen.add(key);rows.push(r);}
   for(const [k,v] of Object.entries(n.withheld))withheld[k]=(withheld[k]??0)+v;for(const [k,v] of Object.entries(n.acceptedCategories))acceptedCategories[k]=(acceptedCategories[k]??0)+v;
  }
 }
 return {rows,games,withheld,acceptedCategories};
}
function audit(cache){
 const {rows,games,withheld,acceptedCategories}=cache,counts={},byStat=new Map(),teamGames=new Map();
 for(const g of games)for(const t of [g.home,g.away])teamGames.set(t,(teamGames.get(t)??0)+1);
 for(const r of rows)for(const [k,v] of Object.entries(r.stats)){assert.ok(STATS.includes(k)&&Number.isFinite(v));counts[k]=(counts[k]??0)+1;const id=r.playerKey+':'+r.team+':'+k;byStat.set(id,(byStat.get(id)??0)+1);}
 const ready={};for(const [key,n] of byStat)if(n>=5){const stat=key.split(':').at(-1);ready[stat]=(ready[stat]??0)+1;}
 return {games:games.length,teams:teamGames.size,teamsWithFiveGames:[...teamGames.values()].filter(n=>n>=5).length,teamsWithEightGames:[...teamGames.values()].filter(n=>n>=8).length,playerGames:rows.length,players:new Set(rows.map(r=>r.playerKey)).size,statCounts:counts,playerTeamStatHistoriesWithFive:ready,withheld,acceptedCategories,completeParticipationVerified:false,projection_enabled:false};
}
async function main(){
 const dir='.ncaaf-source-cache',offline=process.env.NCAAF_MODE==='audit',target=96;
 const existing=new Set(fs.readdirSync(dir).filter(f=>/^game-\d+\.json$/.test(f)).map(f=>f.slice(5,-5)));assert.ok(existing.size>=36,'PHASE1_CACHE_REQUIRED');
 const q=await collect({dir,dates:EXTENDED,target,budget:offline?0:66,offline,selector:expandedSelector(existing)});console.log('NCAAF_EXPANSION',JSON.stringify({status:q.status,requests:q.requests,completed:q.completed,errors:q.errors}));assert.equal(q.status,'BOUNDED_SOURCE_READY');
 const a=audit(loadNormalized({dir}));assert.equal(a.games,target);assert.ok(a.teamsWithFiveGames>=5);for(const k of ['Passing Yards','Rushing Yards','Receiving Yards','Receptions'])assert.ok(a.playerTeamStatHistoriesWithFive[k]>0,k);
 console.log('NCAAF_NORMALIZED_AUDIT',JSON.stringify({status:'BOUNDED_NORMALIZED_HISTORY_READY',requests:q.requests,...a}));if(offline)assert.equal(q.requests,0);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={expandedSelector,loadNormalized,audit,EXTENDED};
