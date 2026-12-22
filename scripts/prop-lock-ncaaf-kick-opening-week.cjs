'use strict';
// Final targeted development expansion for the six-case 2025 kick-return gap.
const fs=require('node:fs'),path=require('node:path');
const {schedule}=require('./ncaaf-source-foundation.cjs');
const {getJson,DATES}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {EXTENDED,loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {validateSeason,transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles,summarize}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {batch,gaps}=require('./prop-lock-ncaaf-return-completion.cjs');
const {collectSafe}=require('./prop-lock-ncaaf-return-stage2.cjs');
const OPENING=['2025-08-30'];
const WEEKDAYS=['2025-08-28','2025-08-29',...EXTENDED.map(d=>new Date(Date.parse(d)-86400000).toISOString().slice(0,10))];
const ALL=[...EXTENDED,...OPENING,...WEEKDAYS].sort(),MAX=64;
async function scoreboards(dir,dates,{collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const games=[];let requests=0;const ids=new Set();
 for(const date of dates){
  if(!ALL.includes(date))throw Error('DATE_OUTSIDE_FIXED_SCOPE');
  const file=path.join(dir,'scoreboard-'+date+'.json'),cached=fs.existsSync(file);
  if(!cached&&!collect)continue;
  let raw;if(cached)raw=JSON.parse(fs.readFileSync(file,'utf8'));else{
   requests++;raw=await getJson('https://site.api.espn.com/apis/site/v2/sports/football/college-football/scoreboard?groups=80&limit=100&dates='+date.replaceAll('-',''),fetcher);
  }
  const q=schedule(raw,{asOf:date,now});if(q.status!=='BOUNDED_SCHEDULE')throw Error('EXTRA_SCOREBOARD_INVALID');
  for(const g of q.games){if(ids.has(g.id))throw Error('EXTRA_SCHEDULE_DUPLICATE');ids.add(g.id);games.push(g);}
  if(!cached){fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);await pause(100);}
 }
 return {games,requests};
}
async function run({collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const cdir='.ncaaf-source-cache',pdir='.ncaaf-history-2024',prior=loadNormalized({dir:pdir,dates:DATES,now});
 let current=loadNormalized({dir:cdir,dates:ALL,now});validateSeason(prior,2024);validateSeason(current,2025);assertFiles(pdir,prior);assertFiles(cdir,current);
 if(prior.games.length!==632||current.games.length<627||current.games.length>627+2*MAX||collect&&current.games.length!==627)throw Error('OPENING_ARCHIVE_SCOPE_INVALID');
 const baseline=transfer(prior,current);let benchmark=baseline,summaryRequests=0,scheduleRequests=0,rounds=[];
 const initial=current.games.length;
 if(collect){
  for(const extra of [OPENING,WEEKDAYS]){
   if(!gaps(benchmark,'current').includes('Kick Returns'))break;
   const r=await scoreboards(cdir,extra,{collect:true,fetcher,now,pause});scheduleRequests+=r.requests;
   const all=await scoreboards(cdir,ALL,{now}),plan=batch(current,all.games,['Kick Returns'],MAX);
   const filled=await collectSafe(cdir,plan.additions,true,{fetcher,now,pause});summaryRequests+=filled.requests;
   current=loadNormalized({dir:cdir,dates:ALL,now});assertFiles(cdir,current);
   if(current.games.length!==initial+summaryRequests)throw Error('OPENING_COUNT_CONFLICT');
   benchmark=transfer(prior,current);
   rounds.push({extraDates:extra.length,scheduleRequests:r.requests,summaryRequests:filled.requests,targeted:plan.targeted,trajectory:plan.trajectory,result:summarize(benchmark)});
  }
 }
 return {contract:'ncaaf-kick-opening-week-v1',priorGames:prior.games.length,currentBefore:initial,currentAfter:current.games.length,priorRows:prior.rows.length,currentRows:current.rows.length,summaryRequests,scheduleRequests,oddsRequests:0,before:summarize(baseline),after:summarize(benchmark),rounds,remaining:{prior:gaps(benchmark,'prior'),current:gaps(benchmark,'current')},calibrationVerified:false,projection_enabled:false,independentHoldout:false,developmentOnly:true};
}
if(require.main===module){const collect=process.argv.includes('--collect');if(collect&&process.env.NCAAF_KICK_OPENING_APPROVED!=='true'){console.error('EXPLICIT_OPENING_APPROVAL_REQUIRED');process.exitCode=1;}else run({collect}).then(a=>console.log('NCAAF_KICK_OPENING',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={scoreboards,OPENING,WEEKDAYS,ALL,run};
