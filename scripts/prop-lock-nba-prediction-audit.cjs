'use strict';
// Private offline research benchmark. No sportsbook lines, deployment, or live picks.
const {nbaHistoryFoundation,NBA_STATS}=require('./nba-history-foundation.js');
const fs=require('node:fs');
const DEFAULT_SPLIT=Object.freeze({calibrationStart:'2026-02-01',holdoutStart:'2026-10-01',endExclusive:'2026-12-21'});
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const mean=rows=>rows.reduce((a,b)=>a+b,0)/rows.length;
const bin=p=>Math.min(4,Math.floor(p*5));
const segment=(d,s)=>d<s.calibrationStart?'WARMUP':d<s.holdoutStart?'CALIBRATION':d<s.endExclusive?'HOLDOUT':'EXCLUDED';
const enough=rows=>rows.length>=100&&new Set(rows.map(r=>r.gameId)).size>=30&&new Set(rows.map(r=>r.playerKey)).size>=20;
function buildCases(rows,split=DEFAULT_SPLIT){
 if(!Array.isArray(rows)||rows.length>150000||!split||!day(split.calibrationStart)||!day(split.holdoutStart)||!day(split.endExclusive)||!(split.calibrationStart<split.holdoutStart&&split.holdoutStart<split.endExclusive))throw Error('INVALID_AUDIT_INPUT');
 // Exclude future rows before normalization, so they cannot invalidate prior identities.
 const history=nbaHistoryFoundation(rows.filter(r=>!day(r?.date)||r.date<split.endExclusive));
 const cases=[],withheld={warmup:0,shortHistory:0,ambiguousPlayerDate:0};
 for(const profile of history.profiles){
  const prior=[];let previous=null;
  const records=profile.records,dates=new Map();
  for(const r of records)dates.set(r.date,(dates.get(r.date)??0)+1);
  for(const target of records){
   if(dates.get(target.date)!==1){prior.length=0;previous=null;withheld.ambiguousPlayerDate++;continue;}
   // Actual team is used only to define the retrospectively eligible same-team
   // played-game cohort. No target minutes, stat or opponent enters the model.
   if(previous&&(target.team!==previous.team||Date.parse(target.date)-Date.parse(previous.date)>45*86400000))prior.length=0;
   const phase=segment(target.date,split);
   if(phase==='WARMUP')withheld.warmup++;
   else if(prior.length<10)withheld.shortHistory++;
   else{
    const last=prior.slice(-10),recent=last.slice(-5),baseline=mean(last.map(r=>r.value));
    const estimatedMinutes=Math.min(48,mean(recent.map(r=>r.minutes)));
    const rate=last.reduce((a,r)=>a+r.value,0)/last.reduce((a,r)=>a+r.minutes,0);
    const usageEstimate=rate*estimatedMinutes;
    // Synthetic half-integer threshold constructed from prior games only; not historical betting odds.
    const line=Math.floor(baseline)+.5,rawProbability=(last.filter(r=>r.value>line).length+1)/(last.length+2);
    cases.push({phase,stat:profile.stat,playerKey:profile.playerKey,gameId:target.gameId,date:target.date,priorThrough:last.at(-1).date,baseline,usageEstimate,line,rawProbability,actual:target.value,outcome:Number(target.value>line)});
   }
   prior.push(target);if(prior.length>10)prior.shift();previous=target;
  }
 }
 return {cases,withheld,issues:history.issues,acceptedPlayerGames:history.acceptedGames};
}
function fitCalibration(cases){
 const groups=cases.filter(r=>r.phase==='CALIBRATION');
 const width=enough(groups)?groups.map(r=>Math.abs(r.actual-r.usageEstimate)).sort((a,b)=>a-b)[Math.ceil((groups.length+1)*.8)-1]:null;
 const bins=Array.from({length:5},(_,i)=>{
  const g=groups.filter(r=>bin(r.rawProbability)===i);
  return {bin:i,cases:g.length,distinctGames:new Set(g.map(r=>r.gameId)).size,distinctPlayers:new Set(g.map(r=>r.playerKey)).size,probability:enough(g)?(g.reduce((a,r)=>a+r.outcome,0)+1)/(g.length+2):null};
 });
 return {width:width??null,bins,calibrationCases:groups.length};
}
function measure(cases,fit){
 const rows=cases.filter(r=>r.phase==='HOLDOUT');
 if(!rows.length)return {cases:0,distinctGames:0,distinctPlayers:0,baselineMAE:null,usageMAE:null,usageBias:null,interval:null,probabilities:null};
 const squared=(p,y)=>(p-y)**2;
 const matched=rows.filter(r=>fit.bins[bin(r.rawProbability)].probability!==null);
 const score=(r,p)=>squared(p,r.outcome);
 const interval=fit.width===null?null:{targetCoverage:.8,observedCoverage:mean(rows.map(r=>Number(r.actual>=Math.max(0,Math.floor(r.usageEstimate-fit.width))&&r.actual<=Math.ceil(r.usageEstimate+fit.width)))),meanWidth:mean(rows.map(r=>Math.ceil(r.usageEstimate+fit.width)-Math.max(0,Math.floor(r.usageEstimate-fit.width))))};
 const reliability=fit.bins.map(b=>{
  const g=matched.filter(r=>bin(r.rawProbability)===b.bin);
  return {bin:b.bin,calibrationCases:b.cases,holdoutCases:g.length,holdoutDistinctGames:new Set(g.map(r=>r.gameId)).size,holdoutDistinctPlayers:new Set(g.map(r=>r.playerKey)).size,estimatedProbability:b.probability,observedFrequency:g.length?mean(g.map(r=>r.outcome)):null};
 });
 return {cases:rows.length,distinctGames:new Set(rows.map(r=>r.gameId)).size,distinctPlayers:new Set(rows.map(r=>r.playerKey)).size,baselineMAE:mean(rows.map(r=>Math.abs(r.actual-r.baseline))),usageMAE:mean(rows.map(r=>Math.abs(r.actual-r.usageEstimate))),usageBias:mean(rows.map(r=>r.usageEstimate-r.actual)),interval,probabilities:{syntheticThreshold:true,rawBrierAll:mean(rows.map(r=>score(r,r.rawProbability))),pairedCases:matched.length,pairedRawBrier:matched.length?mean(matched.map(r=>score(r,r.rawProbability))):null,pairedCalibratedBrier:matched.length?mean(matched.map(r=>score(r,fit.bins[bin(r.rawProbability)].probability))):null,reliability}};
}
function audit(rows,split=DEFAULT_SPLIT){
 const x=buildCases(rows,split);
 const statResults=Object.keys(NBA_STATS).map(stat=>{
  const cases=x.cases.filter(r=>r.stat===stat),fit=fitCalibration(cases),holdout=measure(cases,fit);
  return {stat,calibrationCases:fit.calibrationCases,holdout};
 });
 return {contract:'prop-lock-nba-offline-prediction-audit-v1',status:statResults.every(r=>r.holdout.cases>0&&r.calibrationCases>0)?'HISTORICAL_BENCHMARK_MEASURED':'INSUFFICIENT_BENCHMARK_COVERAGE',split,acceptedPlayerGames:x.acceptedPlayerGames,sourceIssues:x.issues,withheldStatAppearances:x.withheld,statResults,...flags,limitations:['Retrospective same-team played appearances only; DNPs and upcoming roles not modeled.','Synthetic thresholds are not archived market lines; no betting or settlement performance inferred.','Calendar holdout is not independent across players, games, stats or overlapping history.','Bin calibration and interval fit are frozen before holdout; metrics are diagnostic, not deployment approval.','No scenario or opponent adjustment has been evaluated.']};
}
if(require.main===module){
 const file=process.env.NBA_PRIVATE_RETAINED_FILE;
 if(!file)throw Error('EXPLICIT_PRIVATE_ARCHIVE_REQUIRED');
 const size=fs.statSync(file).size;if(size<=0||size>60000000)throw Error('INVALID_ARCHIVE_SIZE');
 const source=JSON.parse(fs.readFileSync(file,'utf8'));
 if(source.schemaVersion!==1||source.source!=='SPORTSDATAVERSE_ESPN_NBA_PRIVATE')throw Error('INVALID_ARCHIVE_PROVENANCE');
 const r=audit(source.rows);
 console.log('NBA_OFFLINE_PREDICTION_AUDIT',JSON.stringify(r));
 if(r.status!=='HISTORICAL_BENCHMARK_MEASURED'||r.statResults.some(x=>x.holdout.cases<100||x.holdout.distinctGames<30||x.holdout.distinctPlayers<20||!x.holdout.interval||!x.holdout.probabilities.pairedCases))process.exitCode=1;
}
module.exports={buildCases,fitCalibration,measure,audit,DEFAULT_SPLIT};
