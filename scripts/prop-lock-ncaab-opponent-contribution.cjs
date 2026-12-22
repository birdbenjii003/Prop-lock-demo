'use strict';
// Separate team-context hypothesis; never substitutes for strict player Trait Match.
const {NBA_STATS}=require('./nba-history-foundation');
const {buildOpponentIndex}=require('./ncaab-opponent-context.cjs');
const {relativeOpponent}=require('./ncaab-trait-upgrade.cjs');
const {buildReplay}=require('./prop-lock-ncaab-three-step-audit.cjs');
const {loadCache}=require('./ncaab-current-cache-research.cjs');
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false,independentHoldout:false,strictTraitMatchChanged:false};
const enough=a=>a.length>=100&&new Set(a.map(r=>r.gameId)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
const mean=a=>a.reduce((n,x)=>n+x,0)/a.length;
function adjust(reference,context){
 if(!Number.isFinite(reference)||reference<0)throw Error('INVALID_REFERENCE');
 if(context?.status!=='OBSERVED_RELATIVE_OPPONENT_CONTEXT'||context.pairedGames<5||context.distinctTeams<3||!Number.isFinite(context.meanDelta)||!Number.isFinite(context.averagePriorProduction)||context.averagePriorProduction<=0)return {eligible:false,value:reference,relativeAdjustment:null};
 const relativeAdjustment=.25*Math.max(-.35,Math.min(.35,context.meanDelta/context.averagePriorProduction));
 return {eligible:true,value:reference*(1+relativeAdjustment),relativeAdjustment};
}
function compare(rows){
 const ready=rows.filter(r=>r.teamContext.eligible),count=ready.length;
 const result={cases:rows.length,eligibleCases:count,eligibleGames:new Set(ready.map(r=>r.gameId)).size,eligiblePlayers:new Set(ready.map(r=>r.playerKey)).size};
 const metrics=a=>({referenceMAE:mean(a.map(r=>Math.abs(r.actual-r.deepScenario))),candidateMAE:mean(a.map(r=>Math.abs(r.actual-r.teamContext.value)))});
 return {...result,paired:enough(ready)?metrics(ready):null,aggregate:enough(rows)?metrics(rows):null};
}
function audit(rows,teamEvidence){
 if(!(teamEvidence instanceof Map))throw Error('SOURCE_TEAM_EVIDENCE_REQUIRED');
 const dates=[...new Set(rows.map(r=>r.date))].sort();
 if(dates.length<8)throw Error('INSUFFICIENT_DATE_COVERAGE');
 const split={calibrationStart:dates[Math.floor(dates.length*.5)],holdoutStart:dates[Math.floor(dates.length*.75)],endExclusive:new Date(Date.parse(dates.at(-1))+86400000).toISOString().slice(0,10)};
 const index=buildOpponentIndex(rows,teamEvidence),cases=buildReplay(rows,split),memo=new Map();
 const scored=cases.map(r=>{
  const key=[r.opponent,r.stat,r.date].join('|');
  if(!memo.has(key))memo.set(key,relativeOpponent(index,r.opponent,r.stat,r.date));
  const context=memo.get(key);return {...r,teamContext:adjust(r.deepScenario,context),pairedTeamGames:context.pairedGames};
 });
 const results=Object.keys(NBA_STATS).map(stat=>{
  const cal=scored.filter(r=>r.stat===stat&&r.phase==='CALIBRATION'),later=scored.filter(r=>r.stat===stat&&r.phase==='DEVELOPMENT_HOLDOUT');
  const calibration=compare(cal),holdout=compare(later);
  const selectedOnCalibration=calibration.paired&&calibration.aggregate&&calibration.paired.candidateMAE<calibration.paired.referenceMAE&&calibration.aggregate.candidateMAE<calibration.aggregate.referenceMAE?'OPPONENT_CONTEXT_CANDIDATE':'DEEP_SCENARIO_REFERENCE';
  const supported=selectedOnCalibration==='OPPONENT_CONTEXT_CANDIDATE'&&holdout.paired&&holdout.aggregate&&holdout.paired.candidateMAE<holdout.paired.referenceMAE&&holdout.aggregate.candidateMAE<holdout.aggregate.referenceMAE;
  return {stat,calibration,holdout,selectedOnCalibration,status:!calibration.paired||!holdout.paired?'INSUFFICIENT_PAIRED_EVIDENCE':supported?'DEVELOPMENT_CONTRIBUTION_OBSERVED':'DEVELOPMENT_CONTRIBUTION_NOT_DEMONSTRATED',strictTraitEligibleLater:later.filter(r=>r.trait.eligible).length};
 });
 return {contract:'prop-lock-ncaab-opponent-context-development-v1',split,results,...flags,limitations:['Uses source-reported team statistics, not player matchups or pace-adjusted defense.','Opponent allowed compared with opposing teams earlier production; five paired games and three teams required.','Fixed conservative experimental relative adjustment, clipped at 8.75%; no production weights changed.','Previously inspected data; no independent or market-line validation.']};
}
if(require.main===module){try{const c=loadCache({season:2027});if(c.withheld.length||c.files!==c.games.length)throw Error('CACHE_REPLAY_CONFLICT');console.log('NCAAB_OPPONENT_CONTEXT_DEVELOPMENT',JSON.stringify({games:c.games.length,...audit(c.rows,c.teamEvidence)}));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={adjust,compare,audit};
