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


// Research triage, not a prediction or a weighted vote. A method may contain
// several correlated references to the same underlying player history.
function assessDecision(report,review,quality){
 const q=quality??{},methods=review.methods;
 const group=(m,k)=>methods[m][k];
 const sides=g=>({above:g.above.length>0,below:g.below.length>0,equal:g.equal.length>0});
 const opposite=(a,b)=>(a.above&&b.below)||(a.below&&b.above);
 // Retain the actual observations at the widest opposing endpoints: bounded,
 // reproducible explanation rather than counting correlated observations as votes.
 const endpoint=(refs,side)=>refs.reduce((best,r)=>!best||(side==='above'?r.value>best.value:r.value<best.value)?r:best,null);
 function conflict(kind,left,right){
  const a=sides(left),b=sides(right);
  if(!opposite(a,b))return null;
  const examples=[];
  if(a.above&&b.below)examples.push({above:endpoint(left.above,'above'),below:endpoint(right.below,'below')});
  if(b.above&&a.below&&left!==right)examples.push({above:endpoint(right.above,'above'),below:endpoint(left.below,'below')});
  return {kind,examples};
 }
 const conflicts=[],add=(kind,a,b)=>{const c=conflict(kind,a,b);if(c)conflicts.push(c);};
 const keys=['deepDive','scenarios','traitMatch'];
 for(const key of keys){
  add('WITHIN_METHOD_HISTORICAL:'+key,group(key,'historical'),group(key,'historical'));
  add('WITHIN_METHOD_CONDITIONAL:'+key,group(key,'conditional'),group(key,'conditional'));
 }
 for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++){
  add('ACROSS_METHOD_HISTORICAL:'+keys[i]+':'+keys[j],group(keys[i],'historical'),group(keys[j],'historical'));
  add('ACROSS_METHOD_CONDITIONAL:'+keys[i]+':'+keys[j],group(keys[i],'conditional'),group(keys[j],'conditional'));
 }
 // Do not compare two conditional alternatives as if either had occurred.
 add('CONDITIONAL_VS_HISTORICAL',review.historical,review.conditional);
 const gate=(id,status,reason)=>({id,status,reason});
 const sampleGate=(id,n)=>n===null||n===undefined?gate(id,'UNKNOWN','SAMPLE_COUNT_NOT_EXPOSED'):n<5?gate(id,'REVIEW','FEWER_THAN_FIVE_RECORDED_GAMES'):gate(id,'OBSERVED','AT_LEAST_FIVE_RECORDED_GAMES');
 const gates=[
  ...keys.map(key=>gate('METHOD:'+key,methods[key].hasReference?'OBSERVED':'MISSING',methods[key].hasReference?'NORMALIZED_REFERENCE_PRESENT':'NO_NORMALIZED_REFERENCE')),
  sampleGate('HISTORY',q.history?.all?.games),
  sampleGate('RECENT_HISTORY',q.history?.recent?.games),
  gate('USAGE',q.usage?.unit&&(q.usage.recentAverage!=null||q.usage.productionRate!=null)?'OBSERVED':'UNKNOWN',q.usage?.unit&&(q.usage.recentAverage!=null||q.usage.productionRate!=null)?'HISTORICAL_USAGE_OR_RATE_EXPOSED':'NO_USABLE_HISTORICAL_USAGE_OR_RATE'),
  gate('OPPONENT',!report.opponent?'MISSING':q.matchup?.contextAligned===false?'REVIEW':'OBSERVED',!report.opponent?'OPPONENT_NOT_SPECIFIED':q.matchup?.contextAligned===false?'MATCHUP_CONTEXT_NOT_ALIGNED':'RESEARCH_OPPONENT_SPECIFIED_NOT_GAME_VERIFICATION'),
  sampleGate('HEAD_TO_HEAD',q.matchup?.historicalHeadToHead?.games),
  gate('PEERS',q.peers?.distinctPlayers==null||q.peers?.distinctGames==null?'UNKNOWN':q.peers.distinctPlayers<3||q.peers.distinctGames<5?'REVIEW':'OBSERVED',q.peers?.distinctPlayers==null||q.peers?.distinctGames==null?'PEER_COUNTS_NOT_EXPOSED':q.peers.distinctPlayers<3||q.peers.distinctGames<5?'SMALL_PEER_SAMPLE':'PEER_SAMPLE_RECORDED'),
  gate('FRESHNESS',q.freshness?.status==='OBSERVED_DATE'?'OBSERVED':q.freshness?.status==='LONG_GAP_REVIEW'?'REVIEW':'UNKNOWN',q.freshness?.status??'OBSERVATION_DATE_NOT_EXPOSED'),
  gate('ROLE_BOUNDARY',q.roleBoundary===true?'REVIEW':q.roleBoundary===false?'OBSERVED':'UNKNOWN',q.roleBoundary===true?'HISTORICAL_TEAM_OR_ROLE_BOUNDARY':q.roleBoundary===false?'NO_BOUNDARY_REPORTED':'ROLE_BOUNDARY_NOT_EXPOSED')
 ];
 const expected=new Set(['LIVE_CONTEXT_NOT_VERIFIED','MARKET_LINE_NOT_VERIFIED','INDEPENDENT_CALIBRATION_UNAVAILABLE']);
 const gaps=[...new Set([...review.gaps,...(q.issues??[]).filter(x=>!expected.has(x)),...gates.filter(g=>g.status!=='OBSERVED').map(g=>g.id+':'+g.reason)])];
 const blockers=[];
 if(review.statuses.playerOut)blockers.push('REPORTED_PLAYER_OUT');
 if(review.statuses.insufficientHistory||q.history?.all?.games===0)blockers.push('INSUFFICIENT_HISTORICAL_EVIDENCE');
 const checks=['MARKET_LINE_NOT_VERIFIED','GAME_AVAILABILITY_NOT_VERIFIED','INDEPENDENT_CALIBRATION_UNAVAILABLE'];
 const status=blockers.length?'RESEARCH_BLOCKED':conflicts.length||review.statuses.historicalConflict||review.statuses.scenarioSensitivity||review.statuses.historicalConditionalConflict||review.sourceFlags.length?'CONFLICT_OR_SOURCE_REVIEW':gaps.length?'EVIDENCE_GAPS_REVIEW':'HISTORICAL_REVIEW_READY';
 const u=q.usage??{};
 const usageComparison=u.unit&&Number.isFinite(u.recentAverage)&&Number.isFinite(u.previousAverage)?{unit:u.unit,recent:u.recentAverage,previous:u.previousAverage,direction:u.recentAverage>u.previousAverage?'INCREASED':u.recentAverage<u.previousAverage?'DECREASED':'UNCHANGED',scope:'SOURCE_REPORTED_HISTORICAL_WINDOWS',verifiedUpcomingRole:false}:null;
 return {contract:'prop-lock-research-decision-v1',status,blockers,gaps,sourceFlags:[...review.sourceFlags],gates,conflicts,usageComparison,decision:'WITHHELD',decisionBlockers:checks,independentMethods:false,combinedScore:null,calibratedConfidence:null,projection_enabled:false,marketLineVerified:false,calibrationVerified:false};
}
module.exports.assessDecision=assessDecision;
