'use strict';
// Observed-history development only. The old cache keys remain immutable.
const fs=require('node:fs'),path=require('node:path');
const {selection,summarize,assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {returnPlan}=require('./prop-lock-ncaaf-sparse-audit.cjs');
const {validateSeason,transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {fill,readSchedules}=require('./prop-lock-ncaaf-calibration-coverage.cjs');
const {DATES,readPriorSchedules}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const PBASE=345,CBASE=480,MAX=96;
function playAudit(raw,knownIds){
 // Count the source schema and explicit participant references, not inferred
 // player outcomes. Text labels are discovery hints, never outcome evidence.
 const plays=new Map();
 const append=p=>{if(p&&typeof p.id==='string'&&/^\d+$/.test(p.id)&&!plays.has(p.id))plays.set(p.id,p);};
 for(const d of [...(Array.isArray(raw?.drives?.previous)?raw.drives.previous:[]),...(raw?.drives?.current?[raw.drives.current]:[])])for(const p of Array.isArray(d?.plays)?d.plays:[])append(p);
 for(const p of Array.isArray(raw?.plays)?raw.plays:[])append(p);
 const result={plays:plays.size,participantArrays:0,fumbleHints:0,interceptionHints:0,fumbleMatchedParticipant:0,interceptionMatchedParticipant:0,participantSchemaKeys:new Set()};
 for(const p of plays.values()){
  const t=[p.type?.text,p.text].filter(v=>typeof v==='string').join(' '),f=/\bfumbl(?:e|es|ed|ing)\b/i.test(t),i=/\bintercept(?:ion|ions|ed|s)\b/i.test(t);
  const participants=[...(Array.isArray(p.participants)?p.participants:[]),...(Array.isArray(p.athletesInvolved)?p.athletesInvolved:[])];
  if(participants.length)result.participantArrays++;
  let matched=false;
  for(const x of participants){
   if(!x||typeof x!=='object')continue;
   for(const k of Object.keys(x))result.participantSchemaKeys.add(k);
   const id=x.athlete?.id??x.player?.id??x.id;
   if(typeof id==='string'&&knownIds.has(id))matched=true;
  }
  result.fumbleHints+=Number(f);result.interceptionHints+=Number(i);
  result.fumbleMatchedParticipant+=Number(f&&matched);result.interceptionMatchedParticipant+=Number(i&&matched);
 }
 return {...result,participantSchemaKeys:[...result.participantSchemaKeys].sort()};
}
function archivePlayAudit(dir,archive){
 const byGame=new Map();for(const r of archive.rows){const ids=byGame.get(r.gameId)??new Set();ids.add(r.playerId);byGame.set(r.gameId,ids);}
 const totals={games:archive.games.length,gamesWithPlays:0,plays:0,participantArrays:0,fumbleHints:0,interceptionHints:0,fumbleMatchedParticipant:0,interceptionMatchedParticipant:0},keys=new Set();
 for(const g of archive.games){
  const a=playAudit(JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),byGame.get(g.id)??new Set());
  totals.gamesWithPlays+=Number(a.plays>0);
  for(const k of Object.keys(totals))if(k!=='games'&&k!=='gamesWithPlays')totals[k]+=a[k];
  for(const k of a.participantSchemaKeys)keys.add(k);
 }
 return {...totals,participantSchemaKeys:[...keys].sort(),completeParticipationVerified:false,zeroInference:false,verifiedOutcomesAdded:0};
}
function currentCandidates(current,schedule,benchmark){
 const ready=benchmark.results.some(r=>['Kick Returns','Punt Returns'].includes(r.stat)&&r.coverage.calibrationReady&&!r.coverage.evaluationReady);
 if(!ready)return {reason:'NO_PRIOR_RETURN_FAMILY_READY',additions:[]};
 const p=returnPlan(current,schedule,MAX),map=new Map(schedule.map(g=>[g.id,g]));
 return {reason:'PRIOR_RETURN_FAMILY_READY',additions:p.selected.map(x=>map.get(x.id))};
}
async function collectSafe(dir,selected,collect,options){
 if(!collect)return {requests:0,completed:0};
 const r=await fill(dir,selected,options);
 if(r.failed.length||r.requests!==selected.length||r.completed!==selected.length)throw Error('BOUNDED_RECOVERY_FAILED:'+JSON.stringify(r.failed));
 return r;
}
async function run({collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const pdir='.ncaaf-history-2024',cdir='.ncaaf-source-cache',p0=loadNormalized({dir:pdir,dates:DATES,now}),c0=loadNormalized({dir:cdir,now});
 validateSeason(p0,2024);validateSeason(c0,2025);assertFiles(pdir,p0);assertFiles(cdir,c0);
 if(p0.games.length<PBASE||p0.games.length>PBASE+MAX||c0.games.length<CBASE||c0.games.length>CBASE+MAX||collect&&(p0.games.length!==PBASE||c0.games.length!==CBASE))throw Error('STAGE2_ARCHIVE_SCOPE_INVALID');
 const ps=(await readPriorSchedules(pdir,{now})).games,cs=readSchedules(cdir,now);
 const baseline=transfer(p0,c0),plan=p0.games.length===PBASE?selection(p0,ps):{targeted:0,trajectory:0,additions:[]};
 const pResult=await collectSafe(pdir,plan.additions,collect,{fetcher,now,pause});
 const p1=collect?loadNormalized({dir:pdir,dates:DATES,now}):p0;
 assertFiles(pdir,p1);if(p1.games.length!==p0.games.length+pResult.completed)throw Error('PRIOR_COUNT_CONFLICT');
 const mid=collect?transfer(p1,c0):baseline,cp=currentCandidates(c0,cs,mid);
 const cResult=await collectSafe(cdir,cp.additions,collect,{fetcher,now,pause});
 const c1=collect?loadNormalized({dir:cdir,now}):c0;
 assertFiles(cdir,c1);if(c1.games.length!==c0.games.length+cResult.completed)throw Error('CURRENT_COUNT_CONFLICT');
 const final=collect&&cResult.completed?transfer(p1,c1):mid;
 return {contract:'ncaaf-return-stage2-v1',priorBefore:p0.games.length,priorAfter:p1.games.length,currentBefore:c0.games.length,currentAfter:c1.games.length,priorRows:p1.rows.length,currentRows:c1.rows.length,priorRequests:pResult.requests,currentRequests:cResult.requests,oddsRequests:0,scheduleRequests:0,priorPlan:{targeted:plan.targeted,trajectory:plan.trajectory},currentPlan:{reason:cp.reason,planned:cp.additions.length},before:summarize(baseline),after:summarize(final),playByPlay:{prior:archivePlayAudit(pdir,p1),current:archivePlayAudit(cdir,c1)},developmentOnly:true,projection_enabled:false,calibrationVerified:false,independentHoldout:false};
}
if(require.main===module){const collect=process.argv.includes('--collect');if(collect&&process.env.NCAAF_RETURN_STAGE2_APPROVED!=='true'){console.error('EXPLICIT_STAGE2_APPROVAL_REQUIRED');process.exitCode=1;}else run({collect}).then(a=>console.log('NCAAF_RETURN_STAGE2',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={playAudit,currentCandidates,collectSafe,run};
