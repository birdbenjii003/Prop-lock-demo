'use strict';
const fs=require('node:fs'),path=require('node:path');
const {schedule,collect,conflictReasons,pendingReasons}=require('./nhl-history-foundation.cjs');
const clubs='ANA BOS BUF CAR CBJ CGY CHI COL DAL DET EDM FLA LAK MIN MTL NJD NSH NYI NYR OTT PHI PIT SEA SJS STL TBL TOR UTA VAN VGK WPG WSH'.split(' ');
function mergeSchedules(schedules){
 const map=new Map();
 for(const raw of schedules)for(const g of schedule(raw)){
  if(map.has(g.gameId)&&JSON.stringify(map.get(g.gameId))!==JSON.stringify(g))throw Error('Schedule identity conflict');
  map.set(g.gameId,g);
 }
 return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId-b.gameId);
}
function select(games,n=192){
 if(!Number.isInteger(n)||n<1||n>384)throw Error('Invalid sample size');
 // Contiguous league-wide opening window preserves appearance depth better than sparse random games.
 return games.slice(0,n);
}
async function collectBatch(games,cache,load,limit=24,quarantine=false){
 return collect(games,{cache,load,limit,quarantine});
}
async function main(){
 const target=Number(process.env.NHL_HISTORY_TARGET||192);
 if(![192,384].includes(target))throw Error('Unsupported historical target');
 const dir=process.env.NHL_CACHE_DIR||'.nhl-cache';
 fs.mkdirSync(dir,{recursive:true});
 let requests=0;
 async function get(endpoint){
  if(++requests>56)throw Error('Request budget exceeded');
  const r=await fetch('https://api-web.nhle.com/v1/'+endpoint,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('HTTP '+r.status);
  const reader=r.body.getReader(),parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Response limit');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
 }
 function read(name){try{return JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));}catch{return null;}}
 function save(name,value){const dest=path.join(dir,name);fs.writeFileSync(dest+'.tmp',JSON.stringify(value));fs.renameSync(dest+'.tmp',dest);}
 const schedules=[];
 for(const club of clubs){const name='schedule-'+club+'.json';let raw=read(name);if(raw){try{schedule(raw);}catch{raw=null;}}if(!raw){raw=await get('club-schedule-season/'+club+'/20252026');schedule(raw);save(name,raw);}schedules.push(raw);}
 const games=select(mergeSchedules(schedules),target),cache=new Map();
 for(const g of games){const raw=read('game-'+g.gameId+'.json');if(raw)cache.set(g.gameId,raw);}
 const result=await collectBatch(games,cache,g=>get('gamecenter/'+g.gameId+'/boxscore'),24,true);
 for(const [id,raw] of cache)save('game-'+id+'.json',raw);
 const covered=[...new Set(result.rows.map(r=>r.team))].sort();
 const unexpected=result.withheld.filter(r=>!['NO_ICE_TIME',...conflictReasons,...pendingReasons].includes(r.reason));
 const report={target,selected:games.length,completed:result.completed.length,partial:result.partial,pendingReview:result.withheld.filter(r=>pendingReasons.includes(r.reason)),documentedWithheld:result.withheld.filter(r=>conflictReasons.includes(r.reason)),failures:result.failures,unexpectedWithheld:unexpected,remaining:games.length-result.completed.length-result.partial.length,teams:covered,playerDepth:result.playerDepth,requests,reused:result.reused,seasonCompletenessVerified:false,calibrationEnabled:false};
 console.log('NHL_EXPANDED_HISTORY_AUDIT',JSON.stringify(report));
 if(result.failures.length||unexpected.length)process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={mergeSchedules,select,collectBatch};
