'use strict';
// Conditional on actually entering in relief; not a pregame prediction.
const fs=require('node:fs'),path=require('node:path');
const stats=['saves','shotsAgainst','goalsAgainst'];
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const enough=a=>a.length>=100&&new Set(a.map(r=>r.game)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
function casesFor(rows){
 const phases={'202302':'REFERENCE','202402':'CALIBRATION','202502':'HOLDOUT'},groups=new Map(),seen=new Set();
 for(const r of rows){
  if(r.role!=='GOALIE'||r.goalieRole!=='RELIEVER')continue;
  const p=phases[r.gameId.slice(0,6)],key=r.gameId+'|'+r.playerKey;
  if(!p||seen.has(key)||!/^\d{10}$/.test(r.gameId)||!/^\d{4}-\d\d-\d\d$/.test(r.date)||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||r.playerKey!=='nhl:'+r.playerId||r.team===r.opp||!stats.every(s=>Number.isSafeInteger(r.stats[s])&&r.stats[s]>=0)||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst)throw Error('INVALID_RELIEF_ROW');
  const year=Number(r.gameId.slice(0,4));if(![year,year+1].includes(Number(r.date.slice(0,4))))throw Error('SEASON_DATE_CONFLICT');
  seen.add(key);const a=groups.get(p)??[];a.push({...r,game:r.gameId});groups.set(p,a);
 }
 const reference=groups.get('REFERENCE')??[],cal=groups.get('CALIBRATION')??[],hold=groups.get('HOLDOUT')??[];
 const coverage=Object.fromEntries([['REFERENCE',reference],['CALIBRATION',cal],['HOLDOUT',hold]].map(([p,a])=>[p,{cases:a.length,games:new Set(a.map(r=>r.game)).size,players:new Set(a.map(r=>r.playerKey)).size,ready:enough(a)}]));
 if(![reference,cal,hold].every(enough))return {coverage,cases:[]};
 const latest=a=>a.map(r=>r.date).sort().at(-1),earliest=a=>a.map(r=>r.date).sort()[0];
 if(!(latest(reference)<earliest(cal)&&latest(cal)<earliest(hold)))throw Error('NON_CHRONOLOGICAL_PARTITIONS');
 const cases=[];
 for(const stat of stats){
  const baseline=mean(reference.map(r=>r.stats[stat])),line=Math.floor(baseline)+.25;
  const rawProbability=(reference.filter(r=>r.stats[stat]>line).length+1)/(reference.length+2);
  for(const [phase,a] of [['CALIBRATION',cal],['HOLDOUT',hold]])for(const r of a)cases.push({stat,role:'GOALIE:RELIEVER:CONDITIONAL_POOL',playerKey:r.playerKey,game:r.game,period:r.date,priorThrough:latest(reference),phase,baseline,usage:null,actual:r.stats[stat],line,outcome:Number(r.stats[stat]>line),rawProbability});
 }
 return {coverage,cases};
}
async function run(){
 const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs'),{compare}=require('./nhl-relief-bulk-evidence-v2.cjs'),{evaluate}=require('./prop-lock-multisport-calibration.cjs');
 const q=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),dir='.nhl-cache',names=fs.readdirSync(dir),read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 if(q.reports.length!==3||q.reports.some((r,i)=>r.season!==2024+i||r.matchedBoxGames!==1312))throw Error('SOURCE_SCOPE');
 const games=mergeSchedules(names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n)).map(read)).filter(g=>names.includes('game-'+g.gameId+'.json')).slice(0,384);
 if(games.length!==384)throw Error('RETAINED_384_GAME_CACHE_REQUIRED');
 const x=await collectBatch(games,new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')])),()=>{throw Error('FETCH_PROHIBITED');},0,true);
 if(x.failures.length||x.completed.length+x.partial.length!==games.length)throw Error('RETAINED_CACHE_CONFLICT');
 const comparison=compare(q.rows,x.rows);
 if(comparison.retainedReliefRows<30||comparison.exact!==comparison.retainedReliefRows||comparison.conflicts||comparison.missing)throw Error('SOURCE_OVERLAP_CONFLICT');
 const b=casesFor(q.rows),results=evaluate(b.cases);
 const report={contract:'nhl-relief-conditional-benchmark-v1',source:'SportsDataverse CC BY 4.0, upstream NHL',comparison,coverage:b.coverage,results,conditionalMeasuredScopes:results.filter(r=>r.metrics).length,individualizedMeasuredScopesAdded:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,roleKnownPregame:false,archiveDownloads:6,paidRequests:0,limitations:['Conditions on retrospective relief appearance. No DNP or chance of entering is estimated.','Training reference fixed to 2023-24, calibration 2024-25, holdout 2025-26. No target workload or future results used.','Synthetic thresholds, no actual market lines. Not equivalent to the five-prior player benchmark.']};
 fs.mkdirSync('.nhl-relief-evidence',{recursive:true});fs.writeFileSync('.nhl-relief-evidence/conditional-v1.json',JSON.stringify(report));console.log('NHL_RELIEF_CONDITIONAL',JSON.stringify(report));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={casesFor};
