'use strict';
const {validShooting}=require('./ncaab-history-foundation.cjs');
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
function archetype(rows,before){
 const a=rows.filter(r=>r.date<before).sort(order).slice(-10);
 const empty={status:'INSUFFICIENT_ARCHETYPE_EVIDENCE',games:a.length,minutes:null,shotMix:null,per40:null,verifiedPosition:false};
 if(a.length<5||new Set(a.map(r=>r.date)).size!==a.length||new Set(a.map(r=>r.team)).size!==1||a.some(r=>!Number.isFinite(r.minutes)||r.minutes<=0||!r.shooting||!validShooting(r)))return empty;
 const minutes=a.reduce((s,r)=>s+r.minutes,0),sum=k=>a.reduce((s,r)=>s+r.shooting[k],0),fg=sum('fgAttempts'),three=sum('threeAttempts'),ft=sum('ftAttempts');
 if(!fg)return {...empty,status:'NO_FIELD_GOAL_ATTEMPTS'};
 const rates={fieldGoalAttempts:fg*40/minutes,threeAttempts:three*40/minutes,freeThrowAttempts:ft*40/minutes};
 for(const k of ['assists','rebounds','steals','blocks','turnovers'])rates[k]=a.reduce((s,r)=>s+r[k],0)*40/minutes;
 if(!Object.values(rates).every(Number.isFinite))return empty;
 return {status:'OBSERVED_STYLE_PROFILE',games:a.length,minutes:minutes/a.length,shotMix:{threeShare:three/fg,twoShare:(fg-three)/fg,freeThrowsPerFieldGoal:ft/fg},per40:rates,verifiedPosition:false,kind:'CONTINUOUS_BOX_SCORE_STYLE_NOT_POSITION_OR_SHOT_LOCATION'};
}
function compareStyle(a,b){
 if(a.status!=='OBSERVED_STYLE_PROFILE'||b.status!=='OBSERVED_STYLE_PROFILE')return {status:'STYLE_UNAVAILABLE',matches:false};
 // Fixed diagnostic tolerances; not learned, calibrated, or used to adjust predictions.
 const distances={minutes:Math.abs(a.minutes-b.minutes)/5,threeShare:Math.abs(a.shotMix.threeShare-b.shotMix.threeShare)/.15};
 for(const k of ['fieldGoalAttempts','freeThrowAttempts','assists','rebounds'])distances[k]=Math.abs(a.per40[k]-b.per40[k])/Math.max(k==='fieldGoalAttempts'?3:2,a.per40[k]*.3);
 return {status:'STYLE_COMPARED',matches:Object.values(distances).every(d=>d<=1),distances};
}
function styleSample(matched){
 const n=matched.length,players=new Set(matched.map(r=>r.playerKey)).size,games=new Set(matched.map(r=>r.gameId)).size,ready=n>=15&&players>=5&&games>=5;
 return {status:ready?'DESCRIPTIVE_STYLE_SAMPLE':'INSUFFICIENT_STYLE_SAMPLE',appearances:n,players,games,average:ready?mean(matched.map(r=>r.value)):null,meanDelta:ready?mean(matched.map(r=>r.value-r.baseline)):null,automaticAdjustment:null,kind:'EXPERIMENTAL_STRICT_TRAIT_PLUS_STYLE_FILTER'};
}
function relativeOpponent(index,opponent,stat,asOf){
 const games=(index.get(opponent)??[]).filter(g=>g.date<asOf),matched=[];
 for(const g of games){
  const allowed=g.sourceAllowed?.[stat]?.value;
  if(!Number.isFinite(allowed)||!g.opponent)continue;
  const prior=(index.get(g.opponent)??[]).filter(x=>x.date<g.date&&Number.isFinite(x.sourceProduced?.[stat]?.value)).slice(-10);
  if(prior.length<5)continue;
  const baseline=mean(prior.map(x=>x.sourceProduced[stat].value));
  matched.push({gameId:g.gameId,team:g.opponent,allowed,baseline,delta:allowed-baseline});
 }
 const distinctTeams=new Set(matched.map(x=>x.team)).size,ready=matched.length>=5&&distinctTeams>=3;
 return {status:ready?'OBSERVED_RELATIVE_OPPONENT_CONTEXT':'INSUFFICIENT_RELATIVE_OPPONENT_SAMPLE',candidateGames:games.length,pairedGames:matched.length,distinctTeams,averageAllowed:ready?mean(matched.map(x=>x.allowed)):null,averagePriorProduction:ready?mean(matched.map(x=>x.baseline)):null,meanDelta:ready?mean(matched.map(x=>x.delta)):null,kind:'OPPONENT_ALLOWED_VS_THOSE_TEAMS_PRIOR_REPORTED_STAT_TOTALS',conferenceStrength:null,automaticAdjustment:null};
}
function appearanceGaps(rows,asOf,sample){
 const a=rows.filter(r=>r.date<asOf).sort(order),buckets={oneDay:[],twoDays:[],threePlusDays:[]};let duplicateDates=0;
 for(let i=1;i<a.length;i++){
  const gap=(Date.parse(a[i].date)-Date.parse(a[i-1].date))/86400000;
  if(gap<=0){duplicateDates++;continue;}
  buckets[gap===1?'oneDay':gap===2?'twoDays':'threePlusDays'].push(a[i]);
 }
 const last=a.at(-1),gap=last?(Date.parse(asOf)-Date.parse(last.date))/86400000:null;
 return {daysSinceLastObservedAppearance:gap,duplicateDates,byPreviousAppearanceGap:Object.fromEntries(Object.entries(buckets).map(([k,v])=>[k,sample(v)])),verifiedTeamRest:false,travel:null,birthday:null,kind:'OBSERVED_PLAYER_APPEARANCE_GAP_NOT_CONFIRMED_REST'};
}
function reliability({style,stylePeers,relative,peer,source,calendar}){
 const gate=(ready,reason)=>({status:ready?'DESCRIPTIVE_EVIDENCE_AVAILABLE':'WITHHELD_OR_SPARSE',reason:ready?null:reason});
 return {style:gate(style.status==='OBSERVED_STYLE_PROFILE','MINIMUM_FIVE_COMPLETE_SHOOTING_ROWS'),stylePeers:gate(stylePeers.status==='DESCRIPTIVE_STYLE_SAMPLE','15_APPEARANCES_5_PLAYERS_5_GAMES'),strictPeers:gate(peer.appearances>=15&&peer.players>=5&&peer.games>=5,'15_APPEARANCES_5_PLAYERS_5_GAMES'),opponentTeam:gate(source?.games>=5,'FIVE_PAIRED_SOURCE_TEAM_GAMES'),relativeOpponent:gate(relative.status==='OBSERVED_RELATIVE_OPPONENT_CONTEXT','FIVE_GAMES_THREE_TEAMS_EACH_WITH_FIVE_PRIOR_GAMES'),appearanceTiming:gate(Object.values(calendar.byPreviousAppearanceGap).some(x=>x.games>=5),'FIVE_APPEARANCES_PER_SPLIT'),independentCalibration:false,combinedScore:null,automaticAdjustment:null};
}
module.exports={archetype,compareStyle,styleSample,relativeOpponent,appearanceGaps,reliability};
