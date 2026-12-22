'use strict';
// Bounded prior-season seed. No sportsbook requests, no mutation of 2025 history.
const fs=require('node:fs'),path=require('node:path');
const {schedule}=require('./ncaaf-source-foundation.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {plan,fill}=require('./prop-lock-ncaaf-calibration-coverage.cjs');
const {loadSource}=require('./ncaaf-trait-match-audit.cjs');
const {audit}=require('./prop-lock-ncaaf-opponent-contribution.cjs');
const SEASON=2024,TARGET=64;
const DATES=['2024-08-31','2024-09-07','2024-09-14','2024-09-21','2024-09-28','2024-10-05','2024-10-12','2024-10-19','2024-10-26','2024-11-02','2024-11-09','2024-11-16','2024-11-23'];
const DIR='.ncaaf-history-2024',BASE='https://site.api.espn.com/apis/site/v2/sports/football/college-football/';
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,independentHoldout:false};
async function getJson(url,fetcher){
 const r=await fetcher(url,{signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'});
 if(!r.ok||!r.body)throw Error('HTTP_'+r.status);
 const reader=r.body.getReader(),parts=[];let bytes=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>8*1024*1024){await reader.cancel();throw Error('RESPONSE_TOO_LARGE');}parts.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
async function readPriorSchedules(dir,{collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const games=[],ids=new Set();let requests=0;
 for(const date of DATES){
  const file=path.join(dir,'scoreboard-'+date+'.json'),cached=fs.existsSync(file);
  if(!cached&&!collect)throw Error('PRIOR_SCOREBOARD_NOT_RETAINED:'+date);
  let raw;if(cached)raw=JSON.parse(fs.readFileSync(file,'utf8'));else{requests++;raw=await getJson(BASE+'scoreboard?groups=80&limit=100&dates='+date.replaceAll('-',''),fetcher);}
  const q=schedule(raw,{asOf:date,now});if(q.status!=='BOUNDED_SCHEDULE'||!q.games.length)throw Error('PRIOR_SCOREBOARD_INVALID:'+date);
  for(const g of q.games){if(ids.has(g.id)||g.date!==date)throw Error('PRIOR_SCHEDULE_IDENTITY_CONFLICT');ids.add(g.id);games.push(g);}
  if(!cached){fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);await pause(100);}
 }
 return {games,requests};
}
async function expand({dir=DIR,collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 // Never modify or overwrite the 2025 archive path.
 if(path.basename(path.resolve(dir))==='.ncaaf-source-cache')throw Error('CURRENT_SEASON_ARCHIVE_PROTECTED');
 fs.mkdirSync(dir,{recursive:true});
 const scheduleResult=await readPriorSchedules(dir,{collect,fetcher,now,pause});
 const before=loadNormalized({dir,dates:DATES,now});
 const existing=new Set(before.games.map(g=>g.id));
 const fileIds=fs.readdirSync(dir).filter(n=>/^game-\d+\.json$/.test(n)).map(n=>n.slice(5,-5));
 if(fileIds.length!==existing.size||fileIds.some(x=>!existing.has(x)))throw Error('PRIOR_ARCHIVE_SCOPE_CONFLICT');
 const p=plan(scheduleResult.games,existing,{target:TARGET,maxNew:collect?TARGET:0});
 const fetched=collect?await fill(dir,p.additions,{fetcher,now,pause}):{requests:0,completed:0,failed:[]};
 if(fetched.failed.length)throw Error('PRIOR_SUMMARY_RECOVERY_STOPPED:'+fetched.failed[0].reason);
 const after=loadNormalized({dir,dates:DATES,now});
 if(after.games.length!==before.games.length+fetched.completed||after.games.length>TARGET||after.games.some(g=>!g.date.startsWith(SEASON+'-')))throw Error('PRIOR_ARCHIVE_RECOVERY_CONFLICT');
 if(after.games.length<40)throw Error('PRIOR_SEED_INSUFFICIENT');
 const source=loadSource(after,dir),a=audit(after.rows,after.games,source);
 return {contract:'prop-lock-ncaaf-prior-season-seed-v1',season:SEASON,scheduledGames:scheduleResult.games.length,retainedBefore:before.games.length,retainedAfter:after.games.length,summaryRequests:fetched.requests,scheduleRequests:scheduleResult.requests,oddsRequests:0,plan:{before:p.before,after:p.after},audit:a,...flags};
}
if(require.main===module){const collect=process.argv.includes('--collect');if(collect&&process.env.NCAAF_PRIOR_SEED_APPROVED!=='true'){console.error('EXPLICIT_SEED_APPROVAL_REQUIRED');process.exitCode=1;}else expand({collect}).then(a=>console.log('NCAAF_PRIOR_SEED',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={SEASON,TARGET,DATES,readPriorSchedules,expand,getJson};
