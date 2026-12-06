'use strict';
const {nbaScenarios}=require('./nba-scenarios');
const {nbaGameContext}=require('./nba-game-context');
const {nbaScenariosInjury}=require('./nba-scenarios-injury');
const {nbaScenariosConditions}=require('./nba-scenarios-conditions');
const {nbaScenariosRotation}=require('./nba-scenarios-rotation');
const {nbaScenariosCalibration}=require('./nba-scenarios-calibration');
function nbaScenariosCombined(profile,line,{now=Date.now(),roster,schedule,candidate,fetchedAt,profiles=[],opponentRoster,opponentSchedule,teamPace,opponentPace,participation,customMinutes=null}={}){
 const disabled={projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null};
 const fail=reason=>({status:'UNAVAILABLE',reason,...disabled});
 if(!Number.isFinite(now)||Math.abs(now)>8.64e15)return fail('INVALID_CLOCK');
 const asOf=new Date(now).toISOString().slice(0,10);
 const baseline=nbaScenarios(profile,line,{asOf,customMinutes});
 if(baseline.status==='UNAVAILABLE')return fail('INVALID_RESEARCH_INPUT');
 const context=nbaGameContext(profile,roster,schedule,{now});
 const available=context.status==='MATCHED_SOURCE_CONTEXT';
 const unavailable=reason=>({status:'UNAVAILABLE',reason});
 const injuries=available?nbaScenariosInjury(profile,line,{now,roster,schedule,context,candidate,fetchedAt,profiles,opponentRoster,opponentSchedule,customMinutes}):null;
 const conditions=available?nbaScenariosConditions(context,{now,schedule,opponentSchedule,teamPace,opponentPace}):unavailable('GAME_CONTEXT_UNVERIFIED');
 const calibration=available?nbaScenariosCalibration(profile,line,{asOf,team:context.team}):unavailable('GAME_CONTEXT_UNVERIFIED');
 const rotation=(injuries?.injury?.teammates||[]).filter(p=>['OUT','DOUBTFUL','QUESTIONABLE'].includes(p.status)).map(p=>({playerId:p.playerId,currentStatus:p.status,evidence:nbaScenariosRotation(profile,p.playerId,participation,{asOf,team:context.team,line})}));
 const flags=new Set(injuries?.flags||[]);
 const alternatives=[];
 if(baseline.assumptionConflict)flags.add('MINUTES_ASSUMPTIONS_CROSS_LINE');
 if(calibration.relation==='TOUCHES_OR_CROSSES')flags.add('HISTORICAL_INTERVAL_TOUCHES_OR_CROSSES_LINE');
 if(calibration.status==='HISTORICAL_INTERVAL_AUDIT'&&calibration.observedCoverage<calibration.targetCoverage)flags.add('HISTORICAL_COVERAGE_BELOW_TARGET');
 for(const r of rotation){
  const e=r.evidence;
  if(e.status!=='DESCRIPTIVE_ROTATION_SPLITS')continue;
  const a=e.withTeammate.average,b=e.withoutTeammate.average;
  alternatives.push({type:'OBSERVED_COHORT_MEANS',playerId:r.playerId,currentStatus:r.currentStatus,withTeammate:a,withoutTeammate:b,withGames:e.withTeammate.games,withoutGames:e.withoutTeammate.games});
  if((a-line)*(b-line)<0)flags.add('ROTATION_COHORTS_ON_OPPOSITE_SIDES');
 }
 const injury=injuries?.injury||unavailable('GAME_CONTEXT_UNVERIFIED');
 const opponentInjury=injuries?.opponentInjury||unavailable('GAME_CONTEXT_UNVERIFIED');
 const missing=[];
 if(!available)missing.push('GAME_CONTEXT');
 if(injury.status!=='MATCHED_REPORT_CONTEXT')missing.push('PLAYER_TEAM_INJURIES');
 if(opponentInjury.status!=='MATCHED_REPORT_CONTEXT')missing.push('OPPONENT_INJURIES');
 for(const k of ['teamRest','opponentRest','teamPace','opponentPace'])if(!conditions[k]||conditions[k].status==='UNAVAILABLE')missing.push(k);
 if(calibration.status!=='HISTORICAL_INTERVAL_AUDIT')missing.push('HISTORICAL_INTERVAL');
 if(rotation.some(r=>r.evidence.status!=='DESCRIPTIVE_ROTATION_SPLITS'))missing.push('ROTATION_HISTORY');
 const out=injury.selectedStatus==='OUT';
 return {status:out?'PLAYER_OUT':available?'DESCRIPTIVE_COMBINED_EVIDENCE':'HISTORICAL_ONLY',asOf,line,context,baseline,injury,opponentInjury,conditions,calibration,rotation,flags:[...flags],alternatives,missing,conditionalEstimatesUsable:available&&injury.status==='MATCHED_REPORT_CONTEXT'&&!out&&baseline.status==='ILLUSTRATIVE_NOT_CALIBRATED',...disabled,limitations:['Historical intervals are baseline-only, not condition-adjusted.','Historical cohort averages are not forecasts or causal effects.','Source acquisition, coverage and live publication require separate validation.']};
}
module.exports={nbaScenariosCombined};
