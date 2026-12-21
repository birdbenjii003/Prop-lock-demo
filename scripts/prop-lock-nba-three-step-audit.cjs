'use strict';
// Retrospective feature replay, not the full live three-step system or a live projection.
const {nbaHistoryFoundation,NBA_STATS}=require('./nba-history-foundation.js');
const {traitDimensions,traitFloors}=require('./nba-trait-match.js');
const {DEFAULT_SPLIT}=require('./prop-lock-nba-prediction-audit.cjs');
const fs=require('node:fs');
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false};
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const diff=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
const gapBucket=n=>n===1?1:n===2?2:3;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const stats=Object.keys(NBA_STATS);
const phase=(d,s)=>d<s.calibrationStart?'WARMUP':d<s.holdoutStart?'CALIBRATION':'DEVELOPMENT_HOLDOUT';
const names=['baseline','deep','deepScenario','threeStep'];
function buildReplay(rows,split=DEFAULT_SPLIT){
 if(!Array.isArray(rows)||rows.length>150000||!split||!day(split.calibrationStart)||!day(split.holdoutStart)||!day(split.endExclusive)||!(split.calibrationStart<split.holdoutStart&&split.holdoutStart<split.endExclusive))throw Error('INVALID_REPLAY_INPUT');
 const history=nbaHistoryFoundation(rows.filter(r=>!day(r?.date)||r.date<split.endExclusive)),byPlayer=new Map();
 for(const p of history.profiles){if(!byPlayer.has(p.playerKey))byPlayer.set(p.playerKey,{});byPlayer.get(p.playerKey)[p.stat]=p.records;}
 const featureRows=[];
 for(const [playerKey,series] of byPlayer){
  const base=series.Points,dates=new Map(),prior=[];
  for(const r of base)dates.set(r.date,(dates.get(r.date)??0)+1);
  let previous=null;
  for(let i=0;i<base.length;i++){
   const target=base[i];
   if(dates.get(target.date)!==1){prior.length=0;previous=null;continue;}
   const gap=previous?diff(target.date,previous.date):null;
   if(previous&&(target.team!==previous.team||gap>45))prior.length=0;
   // Foundation emits aligned game rows for all eleven stats. Assert the join.
   const v=Object.fromEntries(stats.map(stat=>{const a=series[stat]?.[i];if(!a||a.gameId!==target.gameId||a.date!==target.date||a.team!==target.team||a.opp!==target.opp||a.minutes!==target.minutes)throw Error('STAT_GAME_ALIGNMENT_CONFLICT');return [stat,a.value];}));
   if(prior.length>=10){
    const recent=prior.slice(-10),last5=recent.slice(-5),exposure=recent.reduce((a,r)=>a+r.minutes,0),avgMinutes=exposure/10,rate36=Object.fromEntries(stats.map(stat=>[stat,recent.reduce((a,r)=>a+r.values[stat],0)/exposure*36]));
    // Appearance gaps are known from recorded player appearances, not team rest.
    const matchGap=prior.filter(r=>r.gap!==null&&gapBucket(r.gap)===gapBucket(gap));
    const lastMinutes=mean(last5.map(r=>r.minutes)),scenarioMinutes=Math.min(48,matchGap.length>=3?(lastMinutes+mean(matchGap.map(r=>r.minutes)))/2:lastMinutes);
    for(const stat of stats){
     const baseline=mean(recent.map(r=>r.values[stat]));
     // Existing Deep Dive weights, applied only to this continuous same-team stint.
     const deep=.55*baseline+.30*mean(last5.map(r=>r.values[stat]))+.15*mean(prior.map(r=>r.values[stat]));
     const scenario=rate36[stat]/36*scenarioMinutes;
     featureRows.push({stat,phase:phase(target.date,split),playerKey,gameId:target.gameId,date:target.date,opponent:target.opp,priorThrough:recent.at(-1).date,baseline,deep,scenario,deepScenario:.75*deep+.25*scenario,rate36,avgMinutes,scenarioGapSample:matchGap.length,actual:v[stat]});
    }
   }
   prior.push({date:target.date,minutes:target.minutes,gap:prior.length?gap:null,values:v});previous=target;
  }
 }
 // Peer records are indexed by opponent and stat; evaluation is chronological.
 // Same-day peers are never available, even if their games appear earlier in input.
 const cohorts=new Map(),cases=[];
 for(const r of featureRows){const k=r.stat+'|'+r.opponent;if(!cohorts.has(k))cohorts.set(k,[]);cohorts.get(k).push(r);}
 for(const group of cohorts.values()){
  group.sort((a,b)=>a.date.localeCompare(b.date)||a.playerKey.localeCompare(b.playerKey)||a.gameId.localeCompare(b.gameId));
  let start=0,dayStart=0;
  for(let i=0;i<group.length;i++){
   const r=group[i],dims=traitDimensions[r.stat];
   while(start<i&&diff(r.date,group[start].date)>120)start++;
   if(i===0||r.date!==group[i-1].date)dayStart=i;
   const matches=[];
   for(let j=start;j<dayStart;j++){
    const p=group[j];
    if(p.playerKey===r.playerKey||Math.abs(p.avgMinutes-r.avgMinutes)>5||Math.abs(p.rate36[r.stat]-r.rate36[r.stat])>Math.max(1.8,r.rate36[r.stat]*.25))continue;
    if(!dims.every(d=>Math.abs(p.rate36[d]-r.rate36[d])<=Math.max(traitFloors[d],r.rate36[d]*.30)))continue;
    matches.push(p);
   }
   const players=new Set(matches.map(p=>p.playerKey)).size,games=new Set(matches.map(p=>p.gameId)).size;
   const eligible=matches.length>=15&&players>=5&&games>=5;
   // Peer residual, not peer absolute points; fixed conservative shrinkage.
   const delta=eligible?mean(matches.map(p=>p.actual-p.baseline)):null;
   const threeStep=Math.max(0,r.deepScenario+(eligible?.5*matches.length/(matches.length+30)*delta:0));
   if(r.phase!=='WARMUP')cases.push({...r,threeStep,trait:{eligible,cases:matches.length,players,games,latestDate:matches.at(-1)?.date??null,delta}});
  }
 }
 return {cases,acceptedPlayerGames:history.acceptedGames,issues:history.issues};
}
function scores(rows){
 if(!rows.length)return null;
 return Object.fromEntries(names.map(name=>[name,mean(rows.map(r=>Math.abs(r.actual-r[name])))]));
}
function select(calibration){
 const m=scores(calibration);if(!m)return null;
 // Selection only on prior calibration block, deterministic tie -> simpler.
 return names.reduce((best,n)=>m[n]<m[best]?n:best,names[0]);
}
function audit(rows,split=DEFAULT_SPLIT){
 const replay=buildReplay(rows,split);
 const results=stats.map(stat=>{
  const cal=replay.cases.filter(r=>r.stat===stat&&r.phase==='CALIBRATION'),dev=replay.cases.filter(r=>r.stat===stat&&r.phase==='DEVELOPMENT_HOLDOUT'),selected=select(cal),covered=dev.filter(r=>r.trait.eligible),scenario=dev.filter(r=>r.scenarioGapSample>=3);
  return {stat,calibrationCases:cal.length,developmentCases:dev.length,distinctPlayers:new Set(dev.map(r=>r.playerKey)).size,distinctGames:new Set(dev.map(r=>r.gameId)).size,calibrationMAE:scores(cal),selectedOnCalibration:selected,developmentMAE:scores(dev),selectedDevelopmentMAE:dev.length&&selected?mean(dev.map(r=>Math.abs(r.actual-r[selected]))):null,traitCoveredCases:covered.length,traitCoveredMAE:scores(covered),scenarioGapCoveredCases:scenario.length,scenarioGapCoveredMAE:scores(scenario)};
 });
 return {contract:'prop-lock-nba-three-step-replay-v1',status:results.every(r=>r.calibrationCases>0&&r.developmentCases>0)?'THREE_STEP_REPLAY_MEASURED':'INSUFFICIENT_REPLAY_COVERAGE',split,acceptedPlayerGames:replay.acceptedPlayerGames,sourceIssues:replay.issues,results,...flags,independentHoldout:false,limitations:['Development holdout was already inspected in the baseline benchmark; do not treat as untouched validation.','Played same-team appearances only; target opponent is supplied from historical schedule context.','Deep Dive uses same-stint weighted averages; Scenarios uses historical player appearance gaps/minutes, not verified team rest, injury or rotation.','Trait Match replays matched workload and multi-stat production traits with earlier opponent-game residuals; no confirmed defensive assignments.','Fixed illustrative blends and shrinkage, learned model selection on calibration only; no production approval or probability calibration.','No archived sportsbook lines, betting performance, DNP prediction or full live context.']};
}
if(require.main===module){
 const file=process.env.NBA_PRIVATE_RETAINED_FILE;if(!file)throw Error('EXPLICIT_PRIVATE_ARCHIVE_REQUIRED');
 const size=fs.statSync(file).size;if(size<=0||size>60000000)throw Error('INVALID_ARCHIVE_SIZE');
 const source=JSON.parse(fs.readFileSync(file,'utf8'));
 if(source.schemaVersion!==1||source.source!=='SPORTSDATAVERSE_ESPN_NBA_PRIVATE')throw Error('INVALID_ARCHIVE_PROVENANCE');
 const r=audit(source.rows);console.log('NBA_THREE_STEP_REPLAY_AUDIT',JSON.stringify(r));
 if(r.status!=='THREE_STEP_REPLAY_MEASURED'||r.results.some(x=>x.developmentCases<100||x.distinctGames<30||x.distinctPlayers<20))process.exitCode=1;
}
module.exports={buildReplay,scores,select,audit};
