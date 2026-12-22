'use strict';
// Bounded development-only completion attempt. Never synthesize stat outcomes.
const {returnPlan,sourceCoverage}=require('./prop-lock-ncaaf-sparse-audit.cjs');
const {summarize,assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {collectSafe}=require('./prop-lock-ncaaf-return-stage2.cjs');
const {validateSeason,transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {readSchedules}=require('./prop-lock-ncaaf-calibration-coverage.cjs');
const {DATES,readPriorSchedules}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const BASE24=441,BASE25=573,MAX=96,ROUNDS=2,RETURN=['Kick Returns','Punt Returns'];
function gaps(benchmark,side){
 const field=side==='prior'?'calibrationReady':'evaluationReady';
 return RETURN.filter(stat=>!benchmark.results.some(r=>r.stat===stat&&r.coverage[field]));
}
function batch(archive,schedule,focus,limit=MAX){
 if(!Array.isArray(focus)||focus.some(s=>!RETURN.includes(s))||!Number.isInteger(limit)||limit<0||limit>MAX)throw Error('INVALID_RETURN_BATCH');
 if(!focus.length||!limit)return {additions:[],targeted:0,trajectory:0};
 // Filter *planning* witnesses, never the actual replay data.
 const other=RETURN.filter(s=>!focus.includes(s));
 const rows=archive.rows.map(r=>({...r,stats:Object.fromEntries(Object.entries(r.stats).filter(([k])=>!other.includes(k)))}));
 const desired=returnPlan({...archive,rows},schedule,limit),map=new Map(schedule.map(g=>[g.id,g]));
 const existing=new Set(archive.games.map(g=>g.id)),selected=new Set([...existing,...desired.selected.map(g=>g.id)]);
 const teams=new Map();for(const g of schedule)for(const t of [g.home,g.away]){const a=teams.get(t)??[];a.push(g);teams.set(t,a);}
 // Fill full scheduled trajectories of underrepresented teams. This is
 // schedule-driven and can include previously unobserved return specialists.
 while(selected.size-existing.size<limit){
  const room=limit-(selected.size-existing.size);let best=null;
  for(const [team,a] of teams){
   if(new Set(a.map(g=>g.date)).size<8)continue;
   const missing=a.filter(g=>!selected.has(g.id));if(!missing.length||missing.length>room)continue;
   const picked=a.length-missing.length,score=(Math.max(0,a.length-5)-Math.max(0,picked-5))/missing.length;
   if(score>0&&(!best||score>best.score||score===best.score&&(missing.length<best.missing.length||missing.length===best.missing.length&&team<best.team)))best={team,score,missing};
  }
  if(!best)break;
  for(const g of best.missing)selected.add(g.id);
 }
 const additions=[...selected].filter(id=>!existing.has(id)).map(id=>map.get(id)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 if(additions.length>limit||additions.some(g=>g.status!=='FINAL'))throw Error('RETURN_BATCH_CONFLICT');
 return {additions,targeted:desired.selected.length,trajectory:additions.length-desired.selected.length};
}
async function run({collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const pdir='.ncaaf-history-2024',cdir='.ncaaf-source-cache',readP=()=>loadNormalized({dir:pdir,dates:DATES,now}),readC=()=>loadNormalized({dir:cdir,now});
 let prior=readP(),current=readC();validateSeason(prior,2024);validateSeason(current,2025);assertFiles(pdir,prior);assertFiles(cdir,current);
 const pInitial=prior.games.length,cInitial=current.games.length;
 if(pInitial<BASE24||pInitial>BASE24+ROUNDS*MAX||cInitial<BASE25||cInitial>BASE25+ROUNDS*MAX||collect&&(pInitial!==BASE24||cInitial!==BASE25))throw Error('COMPLETION_ARCHIVE_SCOPE_INVALID');
 const ps=(await readPriorSchedules(pdir,{now})).games,cs=readSchedules(cdir,now);
 let benchmark=transfer(prior,current);const before=summarize(benchmark),rounds=[];
 let pRequests=0,cRequests=0;
 for(let round=1;round<=ROUNDS;round++){
  const pFocus=gaps(benchmark,'prior'),cFocus=gaps(benchmark,'current');
  if(!pFocus.length&&!cFocus.length)break;
  const p=batch(prior,ps,pFocus),c=batch(current,cs,cFocus);
  if(!p.additions.length&&!c.additions.length)break;
  const pr=await collectSafe(pdir,p.additions,collect,{fetcher,now,pause}),cr=await collectSafe(cdir,c.additions,collect,{fetcher,now,pause});
  pRequests+=pr.requests;cRequests+=cr.requests;
  if(collect){
   prior=readP();current=readC();assertFiles(pdir,prior);assertFiles(cdir,current);
   if(prior.games.length!==pInitial+pRequests||current.games.length!==cInitial+cRequests)throw Error('COMPLETION_COUNT_CONFLICT');
   benchmark=transfer(prior,current);
  }
  rounds.push({round,priorFocus:pFocus,currentFocus:cFocus,priorPlan:{targeted:p.targeted,trajectory:p.trajectory},currentPlan:{targeted:c.targeted,trajectory:c.trajectory},priorRequests:pr.requests,currentRequests:cr.requests,result:summarize(benchmark)});
  if(!collect)break;
 }
 const after=summarize(benchmark),remaining={prior:gaps(benchmark,'prior'),current:gaps(benchmark,'current')};
 return {contract:'ncaaf-return-completion-v1',priorBefore:pInitial,priorAfter:prior.games.length,currentBefore:cInitial,currentAfter:current.games.length,priorRows:prior.rows.length,currentRows:current.rows.length,priorRequests:pRequests,currentRequests:cRequests,oddsRequests:0,scheduleRequests:0,before,after,rounds,remaining,returnStatus:!remaining.prior.length&&!remaining.current.length?'OBSERVED_RETURN_BENCHMARK_READY':'RETURN_COVERAGE_STILL_INSUFFICIENT',rareSource:{prior:sourceCoverage(prior.rows).filter(x=>['fumbles','interceptions'].includes(x.family)),current:sourceCoverage(current.rows).filter(x=>['fumbles','interceptions'].includes(x.family))},projection_enabled:false,calibrationVerified:false,independentHoldout:false,developmentOnly:true};
}
if(require.main===module){const collect=process.argv.includes('--collect');if(collect&&process.env.NCAAF_RETURN_COMPLETION_APPROVED!=='true'){console.error('EXPLICIT_COMPLETION_APPROVAL_REQUIRED');process.exitCode=1;}else run({collect}).then(a=>console.log('NCAAF_RETURN_COMPLETION',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={gaps,batch,run};
