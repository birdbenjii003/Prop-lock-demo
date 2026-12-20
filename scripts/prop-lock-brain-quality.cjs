'use strict';
// Diagnostic inventory of source-reported evidence only. No score or predictive weighting.
const count=v=>Number.isSafeInteger(v)&&v>=0?v:null;
const nonnegative=v=>Number.isFinite(v)&&v>=0?v:null;
const str=v=>typeof v==='string'&&v.trim()?v:null;
const bool=v=>typeof v==='boolean'?v:null;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const sample=(value,scope)=>{const n=count(value);return {games:n,scope,status:n===null?'NOT_EXPOSED':n===0?'NO_SAMPLE':n<5?'SMALL_SAMPLE_REVIEW':'OBSERVED_SAMPLE'};};
const peer=(appearances,players,games)=>({appearances:count(appearances),distinctPlayers:count(players),distinctGames:count(games)});
function freshness(date,asOf,scope){
 if(!day(date)||!day(asOf)||date>=asOf)return {latestDate:null,daysBeforeCutoff:null,scope,status:'NOT_EXPOSED_OR_INVALID'};
 const days=(Date.parse(asOf)-Date.parse(date))/86400000;
 return {latestDate:date,daysBeforeCutoff:days,scope,status:days>30?'LONG_GAP_REVIEW':'OBSERVED_DATE'};
}
function assessEvidence(source){
 const {sport,report,details:{deepDive:d,scenarios:s,traitMatch:t}}=source;
 let all,current,recent,h2h,usage,peers,latest=null,latestScope=null,roleBoundary=null,opponentGames=null;
 switch(sport){
 case 'NFL':
  all=sample(d.games,'LOADED_STAT_HISTORY');current=sample(null,'CURRENT_ROLE');recent=sample(count(d.games)===null?null:Math.min(d.games,5),'LAST_5_RECORDED');
  h2h=sample(t.headToHead?.games,'HISTORICAL_MATCHUP');
  usage={unit:str(d.volumeLabel),pairedGames:count(d.pairedGames),recentAverage:nonnegative(d.recentVolume),previousAverage:nonnegative(d.previousVolume)};
  peers=peer(t.opponent?.n,t.opponent?.players,t.opponent?.games);break;
 case 'NBA':
  all=sample(d.all?.games,'LOADED_STAT_HISTORY');current=sample(null,'CURRENT_ROLE');recent=sample(d.last5?.games,'LAST_5');
  h2h=sample(d.headToHead?.games,'HISTORICAL_MATCHUP');
  usage={unit:'minutes',pairedGames:null,recentAverage:nonnegative(d.last5?.minutes),previousAverage:nonnegative(d.previous5?.minutes)};
  peers=peer(t.peerSample?.games,t.peerSample?.players,t.peerSample?.uniqueGames);
  latest=d.latestDate;latestScope='DEEP_DIVE_STAT_HISTORY';break;
 case 'MLB':
  all=sample(d.all?.games,'LOADED_ROLE_STAT_HISTORY');current=sample(null,'CURRENT_ROLE');recent=sample(d.recent?.games,'NATIVE_RECENT_WINDOW');
  h2h=sample(d.h2h?.games,'HISTORICAL_MATCHUP');
  usage={unit:str(s.unit),pairedGames:null,recentAverage:null,previousAverage:null,productionRate:nonnegative(s.rate)};
  peers=peer(t.sample?.games,t.players,t.uniqueGames);break;
 case 'NHL':
  all=sample(d.all?.games,'LOADED_ROLE_STAT_HISTORY');current=sample(d.usage?.currentRole?.games,'HISTORICAL_CURRENT_ROLE');recent=sample(d.usage?.recentRole?.games,'NATIVE_RECENT_ROLE_WINDOW');
  h2h=sample(d.h2h?.games,'HISTORICAL_MATCHUP');
  usage={unit:'minutes',pairedGames:null,currentRoleGames:count(d.usage?.currentRole?.games),recentAverage:nonnegative(d.usage?.recentRole?.averageMinutes),previousAverage:nonnegative(d.usage?.previousRole?.averageMinutes)};
  roleBoundary=bool(d.usage?.roleBoundaryDetected);peers=peer(t.sample?.games,t.players,t.uniqueGames);opponentGames=count(t.opponentEvidence?.games);break;
 case 'NCAAB':
  all=sample(d.all?.games,'LOADED_STAT_HISTORY');current=sample(d.currentTeam?.games,'HISTORICAL_CURRENT_TEAM');recent=sample(d.recent5?.games,'LAST_5_CURRENT_TEAM');
  h2h=sample(d.headToHead?.games,'HISTORICAL_MATCHUP');
  usage={unit:'minutes',pairedGames:null,recentAverage:nonnegative(d.recent5?.minutes),previousAverage:nonnegative(d.previous5?.minutes),shootingEvidenceGames:count(d.usage?.shootingVolume?.currentTeam?.observedGames)};
  roleBoundary=bool(d.teamBoundaryDetected);peers=peer(t.peerSample?.appearances,t.peerSample?.players,t.peerSample?.games);opponentGames=count(t.opponentGameContext?.all?.games);
  latest=t.playerFeatures?.latestDate;latestScope='TRAIT_PLAYER_FEATURES';break;
 case 'NCAAF':
  all=sample(d.allHistory?.games,'LOADED_STAT_HISTORY');current=sample(d.currentTeam?.games,'HISTORICAL_CURRENT_TEAM');recent=sample(d.recent5?.games,'LAST_5_CURRENT_TEAM');
  h2h=sample(d.headToHead?.games,'HISTORICAL_MATCHUP');
  usage={unit:Array.isArray(d.usage?.observedUnits)&&d.usage.observedUnits.length===1?str(d.usage.observedUnits[0]):null,observedUnits:Array.isArray(d.usage?.observedUnits)?d.usage.observedUnits.filter(str):[],pairedGames:count(s.workload?.pairedGames),recentAverage:nonnegative(d.usage?.recent5?.average),previousAverage:null};
  roleBoundary=bool(d.teamBoundaryDetected);peers=peer(t.peerSample?.appearances,t.peerSample?.players,t.peerSample?.games);opponentGames=count(t.opponentContext?.gameCount);break;
 default:return null;
 }
 // Do not infer a current opponent from a past H2H sample or count references as games.
 const date=freshness(latest,report.asOf,latestScope);
 const matchup={researchOpponent:report.opponent??null,contextAligned:report.contextAligned??null,historicalHeadToHead:h2h,opponentContextGames:opponentGames,upcomingMatchupVerified:false};
 const issues=['LIVE_CONTEXT_NOT_VERIFIED','MARKET_LINE_NOT_VERIFIED','INDEPENDENT_CALIBRATION_UNAVAILABLE'];
 if(all.games===null)issues.push('HISTORY_COUNT_NOT_EXPOSED');else if(all.games===0)issues.push('NO_HISTORY');else if(all.games<5)issues.push('SMALL_HISTORY_SAMPLE');
 if(recent.games!==null&&recent.games<5)issues.push('SMALL_RECENT_SAMPLE');
 if(roleBoundary===true)issues.push('HISTORICAL_TEAM_OR_ROLE_BOUNDARY');
 if(!matchup.researchOpponent)issues.push('OPPONENT_NOT_SPECIFIED');
 else if(h2h.games===0)issues.push('NO_HEAD_TO_HEAD_SAMPLE');else if(h2h.games!==null&&h2h.games<5)issues.push('SMALL_HEAD_TO_HEAD_SAMPLE');
 if(report.contextAligned===false)issues.push('MATCHUP_CONTEXT_NOT_ALIGNED');
 if(peers.distinctGames===null||peers.distinctPlayers===null)issues.push('PEER_SAMPLE_COUNTS_NOT_EXPOSED');
 else if(peers.distinctGames===0||peers.distinctPlayers===0)issues.push('NO_MATCHED_PEER_SAMPLE');
 else if(peers.distinctGames<5||peers.distinctPlayers<3)issues.push('SMALL_PEER_SAMPLE_REVIEW');
 if(usage.pairedGames===null)issues.push('PAIRED_USAGE_COUNT_NOT_EXPOSED');else if(usage.pairedGames<5)issues.push('SMALL_PAIRED_USAGE_SAMPLE');
 if(date.status==='NOT_EXPOSED_OR_INVALID')issues.push('LATEST_OBSERVATION_DATE_NOT_EXPOSED');
 else if(date.status==='LONG_GAP_REVIEW')issues.push('LONG_OBSERVATION_GAP_REVIEW');
 return {contract:'prop-lock-evidence-quality-v1',history:{all,current,recent},usage:{...usage,verifiedUpcomingRole:false},matchup,peers:{...peers,scope:sport==='NFL'?'SAME_POSITION_COMPARABLE_DEFENSE_COHORT':'NATIVE_TRAIT_PEER_SAMPLE'},
  sourceStatuses:{deepDiveReliability:str(d.reliability),deepDive:report.methods.deepDive.sourceStatus,scenarios:report.methods.scenarios.sourceStatus,traitMatch:report.methods.traitMatch.sourceStatus},
  freshness:date,roleBoundary,issues,sourceGaps:[...report.missing],sourceFlags:[...report.flags],
  reviewThresholds:{smallGameSampleBelow:5,smallPeerPlayersBelow:3,longGapDaysAbove:30,kind:'REVIEW_HEURISTICS_NOT_VALIDATED_THRESHOLDS'},
  qualityScore:null,calibratedConfidence:null,independentMethods:false,projection_enabled:false};
}
module.exports={assessEvidence};
