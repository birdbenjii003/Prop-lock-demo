'use strict';
// Frozen future-date offline replay gate. It cannot authorize live predictions.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {buildReplay}=require('./prop-lock-nba-three-step-audit.cjs');
const {NBA_STATS}=require('./nba-history-foundation.js');
const lock=require('./prop-lock-nba-reliability-lock.json');
const root=path.join(__dirname,'..'),DAY=86400000;
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false};
const epoch=d=>Date.parse(d+'T00:00:00Z');
const digest=s=>crypto.createHash('sha256').update(s.trimEnd()).digest('hex');
const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(epoch(d))&&new Date(epoch(d)).toISOString().slice(0,10)===d;
const variants=['baseline','deep','deepScenario','threeStep'];
function verifyLock(dir=root){
 for(const [file,sha] of Object.entries(lock.sha256)){
  if(digest(fs.readFileSync(path.join(dir,file),'utf8'))!==sha)throw Error('LOCKED_IMPLEMENTATION_CHANGED:'+file);
 }
 return digest(JSON.stringify(lock));
}
function windowStatus(now=Date.now()){
 if(!Number.isFinite(now))throw Error('INVALID_CLOCK');
 return {status:now<epoch(lock.unlockDate)?'WAITING_FOR_UNSEEN_GAME_WINDOW':'ELIGIBLE_FOR_LOCKED_REPLAY',start:lock.start,endExclusive:lock.endExclusive,unlockDate:lock.unlockDate,...flags};
}
function summarize(rows,base,candidate){
 const count=rows.length,players=new Set(rows.map(r=>r.playerKey)).size,games=new Set(rows.map(r=>r.gameId)).size,dates=new Set(rows.map(r=>r.date)).size;
 const means=rs=>{if(!rs.length)return null;let a=0,b=0;for(const r of rs){a+=Math.abs(r.actual-r[base]);b+=Math.abs(r.actual-r[candidate]);}return {referenceMAE:a/rs.length,candidateMAE:b/rs.length,relativeReduction:a>0?(a-b)/a:null};};
 const totals=means(rows);
 const weeks=Array.from({length:Math.ceil((epoch(lock.endExclusive)-epoch(lock.start))/(7*DAY))},(_,i)=>{
  const group=rows.filter(r=>Math.floor((epoch(r.date)-epoch(lock.start))/(7*DAY))===i);
  return {week:i+1,cases:group.length,...(means(group)??{referenceMAE:null,candidateMAE:null,relativeReduction:null})};
 });
 const enough=count>=lock.minimum.cases&&players>=lock.minimum.players&&games>=lock.minimum.games&&dates>=lock.minimum.dates;
 const usableWeeks=weeks.filter(w=>w.cases>=lock.minimum.weekCases);
 const improvedWeeks=usableWeeks.filter(w=>w.relativeReduction>0).length;
 const status=!enough||usableWeeks.length<lock.minimum.weeks?'INSUFFICIENT_EVIDENCE':totals.relativeReduction===null||totals.relativeReduction<lock.minimum.relativeReduction||improvedWeeks<lock.minimum.weeksImproved?'CONTRIBUTION_NOT_DEMONSTRATED':'CONTRIBUTION_SUPPORTED_IN_LOCKED_REPLAY_ONLY';
 return {status,reference:base,candidate,count,players,games,dates,...(totals??{referenceMAE:null,candidateMAE:null,relativeReduction:null}),weeks,usableWeeks:usableWeeks.length,improvedWeeks};
}
// Public pure evaluator for fixture testing. Never a production approval.
function assessCases(cases){
 if(!Array.isArray(cases)||cases.length>1000000)throw Error('INVALID_REPLAY_CASES');
 const selected=cases.filter(r=>validDay(r?.date)&&r.date>=lock.start&&r.date<lock.endExclusive);
 const keys=new Set();
 for(const r of selected){
  if(!Object.hasOwn(NBA_STATS,r.stat)||!/^nba:\d+$/.test(r.playerKey??'')||!/^\d+$/.test(r.gameId??'')||!validDay(r.priorThrough)||r.priorThrough>=r.date||!Number.isFinite(r.actual)||r.actual<0||variants.some(k=>!Number.isFinite(r[k])||r[k]<0)||!Number.isInteger(r.scenarioGapSample)||r.scenarioGapSample<0||typeof r.trait?.eligible!=='boolean'||(r.trait.eligible&&(!validDay(r.trait.latestDate)||r.trait.latestDate>=r.date))||(!r.trait.eligible&&r.threeStep!==r.deepScenario))throw Error('INVALID_OR_LEAKED_REPLAY_CASE');
  const k=[r.stat,r.playerKey,r.gameId].join('|');if(keys.has(k))throw Error('DUPLICATE_REPLAY_CASE');keys.add(k);
 }
 const results=Object.keys(NBA_STATS).map(stat=>{
  const all=selected.filter(r=>r.stat===stat),scenario=all.filter(r=>r.scenarioGapSample>=3),trait=all.filter(r=>r.trait.eligible);
  const primary=summarize(all,'baseline',lock.primaryByStat[stat]);
  const deep=summarize(all,'baseline','deep');
  const scenarios=summarize(scenario,'deep','deepScenario');
  const scenarioAll=summarize(all,'deep','deepScenario');
  const traits=summarize(trait,'deepScenario','threeStep');
  const traitAll=summarize(all,'deepScenario','threeStep');
  // Require coverage-specific improvement AND no aggregate deterioration.
  const contribution=(matched,aggregate)=>matched.status==='CONTRIBUTION_SUPPORTED_IN_LOCKED_REPLAY_ONLY'&&aggregate.relativeReduction!==null&&aggregate.relativeReduction>=0?'SUPPORTED_FOR_FURTHER_RESEARCH_ONLY':matched.status==='INSUFFICIENT_EVIDENCE'?'WITHHELD_INSUFFICIENT_EVIDENCE':'WITHHELD_NO_INCREMENTAL_SUPPORT';
  return {stat,primary,deep,scenarios,scenarioAll,traits,traitAll,scenarioContribution:contribution(scenarios,scenarioAll),traitContribution:contribution(traits,traitAll)};
 });
 return {contract:'prop-lock-nba-reliability-gate-v1',status:selected.length?'LOCKED_REPLAY_MEASURED':'WAITING_FOR_ELIGIBLE_GAMES',results,...flags,limitations:['Future-date replay of a frozen algorithm, not immutable pregame predictions; archived corrections are possible.','Only recorded same-team played games; no DNP or real market line validation.','Week comparisons are robustness heuristics, not independent statistical confidence intervals.','Support applies only to incremental historical point-estimate research, never live probabilities or betting recommendations.']};
}
function runArchive(source,now=Date.now()){
 const lockDigest=verifyLock(),gate=windowStatus(now);
 if(gate.status!=='ELIGIBLE_FOR_LOCKED_REPLAY')return {...gate,lockDigest};
 if(source?.schemaVersion!==1||source.source!=='SPORTSDATAVERSE_ESPN_NBA_PRIVATE'||!Array.isArray(source.rows)||!Array.isArray(source.coverage))throw Error('PRIVATE_ARCHIVE_REQUIRED');
 const coverage=source.coverage.filter(r=>r.season===2027);
 if(coverage.length!==1||!validDay(coverage[0].lastDate)||coverage[0].lastDate<lock.endExclusive||!Number.isInteger(coverage[0].completedScheduleGames)||!Number.isInteger(coverage[0].gamesWithRows)||coverage[0].gamesWithRows<.98*coverage[0].completedScheduleGames)throw Error('ARCHIVE_WINDOW_INCOMPLETE');
 // Actual target games must exist, rather than trusting metadata alone.
 if(!source.rows.some(r=>validDay(r?.date)&&r.date>=lock.endExclusive&&r.date<new Date(now).toISOString().slice(0,10)))throw Error('ARCHIVE_WINDOW_END_NOT_CORROBORATED');
 const replay=buildReplay(source.rows,{calibrationStart:'2026-02-01',holdoutStart:lock.start,endExclusive:lock.endExclusive});
 if(replay.issues.invalid||replay.issues.duplicate)throw Error('REPLAY_SOURCE_CONFLICT');
 return {...assessCases(replay.cases),lockDigest,start:lock.start,endExclusive:lock.endExclusive,archiveCoverage:{completedScheduleGames:coverage[0].completedScheduleGames,gamesWithRows:coverage[0].gamesWithRows,lastDate:coverage[0].lastDate}};
}
if(require.main===module){
 const lockDigest=verifyLock(),gate=windowStatus();
 if(process.argv.includes('--check')||gate.status!=='ELIGIBLE_FOR_LOCKED_REPLAY')console.log('NBA_RELIABILITY_WINDOW',JSON.stringify({...gate,lockDigest}));
 else{
  const file=process.env.NBA_PRIVATE_RETAINED_FILE;if(!file)throw Error('EXPLICIT_PRIVATE_ARCHIVE_REQUIRED');
  const size=fs.statSync(file).size;if(size<=0||size>60000000)throw Error('INVALID_ARCHIVE_SIZE');
  console.log('NBA_LOCKED_RELIABILITY_REPLAY',JSON.stringify(runArchive(JSON.parse(fs.readFileSync(file,'utf8')))));
 }
}
module.exports={verifyLock,windowStatus,assessCases,runArchive};
