'use strict';
// Conditional on actually entering in relief; not a pregame prediction.
const fs=require('node:fs'),path=require('node:path');
const stats=['saves','shotsAgainst','goalsAgainst'];
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const enough=a=>a.length>=100&&new Set(a.map(r=>r.game)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
function casesFor(rows){
 const phases={'202202':'REFERENCE','202302':'CALIBRATION','202402':'CALIBRATION','202502':'HOLDOUT'},groups=new Map(),seen=new Set(),relief=[];
 for(const r of rows){
  if(r.role!=='GOALIE')continue;
  const p=phases[r.gameId.slice(0,6)],k=r.gameId+'|'+r.playerKey;
  if(!p||seen.has(k)||!['STARTER','RELIEVER'].includes(r.goalieRole)||!/^\d{10}$/.test(r.gameId)||!/^\d{4}-\d\d-\d\d$/.test(r.date)||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||r.playerKey!=='nhl:'+r.playerId||typeof r.team!=='string'||r.team===r.opp||!stats.every(s=>Number.isSafeInteger(r.stats[s])&&r.stats[s]>=0)||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst)throw Error('INVALID_GOALIE_ROW');
  const year=Number(r.gameId.slice(0,4));if(![year,year+1].includes(Number(r.date.slice(0,4))))throw Error('SEASON_DATE_CONFLICT');
  seen.add(k);const a=groups.get(r.playerKey)??[];a.push({...r,game:r.gameId,phase:p});groups.set(r.playerKey,a);
  if(r.goalieRole==='RELIEVER')relief.push({...r,game:r.gameId,phase:p});
 }
 const reference=relief.filter(r=>r.phase==='REFERENCE'),refEnd=reference.map(r=>r.date).sort().at(-1),others=relief.filter(r=>r.phase!=='REFERENCE');
 if(!enough(reference)||others.some(r=>r.date<=refEnd))throw Error('INVALID_REFERENCE');
 const expectedSeconds=mean(reference.map(r=>r.seconds)),pool=Object.fromEntries(stats.map(s=>[s,mean(reference.map(r=>r.stats[s]))]));
 const cases=[],eligible=[],withheld={};
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.game.localeCompare(y.game));let history=[],last=null;
  for(let i=0;i<a.length;){
   let j=i+1;while(j<a.length&&a[j].date===a[i].date)j++;
   const today=a.slice(i,j);i=j;
   if(today.length!==1){history=[];last=null;for(const r of today)if(r.goalieRole==='RELIEVER'&&r.phase!=='REFERENCE')withheld.sameDate=(withheld.sameDate??0)+1;continue;}
   const r=today[0];
   if(last&&(last.team!==r.team||Date.parse(r.date)-Date.parse(last.date)>45*86400000))history=[];
   if(r.goalieRole==='RELIEVER'&&r.phase!=='REFERENCE'){
    if(history.length<5)withheld.insufficientAllRoleHistory=(withheld.insufficientAllRoleHistory??0)+1;
    else{
     const h=history.slice(-5);if(h.some(x=>x.team!==r.team||x.date>=r.date))throw Error('HISTORY_LEAKAGE');
     eligible.push(r);const totalSeconds=h.reduce((s,x)=>s+x.seconds,0);
     for(const stat of stats){
      const baseline=pool[stat],line=Math.floor(baseline)+.25,rawProbability=(reference.filter(x=>x.stats[stat]>line).length+1)/(reference.length+2);
      // Personal rate from five earlier goalie games (any role) times fixed
      // role-specific reference workload. No actual target minutes used.
      const usage=h.reduce((s,x)=>s+x.stats[stat],0)/totalSeconds*expectedSeconds;
      cases.push({stat,role:'GOALIE:RELIEVER:CONDITIONAL_PERSONAL_RATE',playerKey:r.playerKey,game:r.game,period:r.date,priorThrough:h.at(-1).date,phase:r.phase,baseline,usage,actual:r.stats[stat],line,outcome:Number(r.stats[stat]>line),rawProbability});
     }
    }
   }
   history.push(r);history=history.slice(-5);last=r;
  }
 }
 const coverage=Object.fromEntries([['REFERENCE',reference],['CALIBRATION',eligible.filter(r=>r.phase==='CALIBRATION')],['HOLDOUT',eligible.filter(r=>r.phase==='HOLDOUT')]].map(([p,a])=>[p,{cases:a.length,games:new Set(a.map(r=>r.game)).size,players:new Set(a.map(r=>r.playerKey)).size,ready:enough(a)}]));
 return {coverage,cases,withheld,expectedSeconds};
}
async function run(){
 const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs'),{compare}=require('./nhl-relief-bulk-evidence-v2.cjs'),{evaluate}=require('./prop-lock-multisport-calibration.cjs');
 const q=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),dir='.nhl-cache',names=fs.readdirSync(dir),read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 if(q.reports.length!==4||q.reports.some((r,i)=>r.season!==2023+i||r.matchedBoxGames!==1312))throw Error('SOURCE_SCOPE');
 const games=mergeSchedules(names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n)).map(read)).filter(g=>names.includes('game-'+g.gameId+'.json')).slice(0,384);
 if(games.length!==384)throw Error('RETAINED_384_GAME_CACHE_REQUIRED');
 const x=await collectBatch(games,new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')])),()=>{throw Error('FETCH_PROHIBITED');},0,true);
 if(x.failures.length||x.completed.length+x.partial.length!==games.length)throw Error('RETAINED_CACHE_CONFLICT');
 const comparison=compare(q.rows,x.rows);
 if(comparison.retainedReliefRows<30||comparison.exact!==comparison.retainedReliefRows||comparison.conflicts||comparison.missing)throw Error('SOURCE_OVERLAP_CONFLICT');
 const b=casesFor(q.rows),results=evaluate(b.cases);
 const report={contract:'nhl-relief-personal-rate-v2',source:'SportsDataverse CC BY 4.0, upstream NHL',comparison,coverage:b.coverage,results,conditionalPersonalRateMeasuredScopes:results.filter(r=>r.metrics).length,withheld:b.withheld,referenceExpectedSeconds:b.expectedSeconds,individualizedMeasuredScopesAdded:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,roleKnownPregame:false,archiveDownloads:8,paidRequests:0,limitations:['Conditions on retrospective relief appearance. No DNP or chance of entering is estimated.','Reference relief workload fixed to 2022-23; five earlier same-team goalie appearances of any role, 45-day gap reset. Calibration 2023-24 and 2024-25, holdout 2025-26. No target workload used.','Only paired point-estimate MAE compares personal rate; probability and interval metrics remain pooled. Synthetic thresholds; not the original five-prior relief-only benchmark.']};
 fs.mkdirSync('.nhl-relief-evidence',{recursive:true});fs.writeFileSync('.nhl-relief-evidence/personal-rate-v2.json',JSON.stringify(report));console.log('NHL_RELIEF_PERSONAL_RATE_V2',JSON.stringify(report));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={casesFor};
