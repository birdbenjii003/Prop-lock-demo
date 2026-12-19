'use strict';
const {NBA_STATS:STATS}=require('./nba-history-foundation');
const {profiles}=require('./ncaab-history-foundation.cjs');
const {report}=require('./research-evidence-core');
const traits=require('./trait-feature-core');
const {calendarSplits}=require('./ncaab-calendar-context.cjs');
const {historicalScript}=require('./ncaab-game-script.cjs');
const {buildOpponentIndex,opponentContext}=require('./ncaab-opponent-context.cjs');
const {context:liveContext}=require('./ncaab-live-context.cjs');
const upgrade=require('./ncaab-trait-upgrade.cjs');
const dims={Points:['Points','Three Pointers Made','Assists'],Rebounds:['Rebounds','Blocks','Points'],Assists:['Assists','Turnovers','Points'],'Three Pointers Made':['Three Pointers Made','Points','Assists'],Steals:['Steals','Blocks','Turnovers'],Blocks:['Blocks','Rebounds','Steals'],Turnovers:['Turnovers','Assists','Points'],'Points + Rebounds + Assists':['Points','Rebounds','Assists'],'Points + Rebounds':['Points','Rebounds','Blocks'],'Points + Assists':['Points','Assists','Turnovers'],'Rebounds + Assists':['Rebounds','Assists','Points']};
const floors={Points:5,Rebounds:2.5,Assists:2,'Three Pointers Made':1,Steals:.75,Blocks:.75,Turnovers:1};
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const safe={productionEnabled:false,independentEvidence:false,overProbability:null,underProbability:null,predictiveRange:null};
const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null});
function current(a){if(!a.length)return [];let i=a.length-1;while(i>0&&a[i-1].team===a.at(-1).team)i--;return a.slice(i);}
function summarize(a,read,line){
 const v=a.map(read),ready=a.length>=5,average=ready?mean(v):null,total=a.reduce((s,r)=>s+r.minutes,0);
 const sorted=[...v].sort((x,y)=>x-y),n=v.length;
 return {games:n,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',average,median:ready?(sorted[Math.floor((n-1)/2)]+sorted[Math.ceil((n-1)/2)])/2:null,
  minutes:ready?total/n:null,perMinute:ready?v.reduce((s,x)=>s+x,0)/total:null,standardDeviation:ready?Math.sqrt(mean(v.map(x=>(x-average)**2))):null,
  lineComparison:ready?{above:v.filter(x=>x>line).length,below:v.filter(x=>x<line).length,push:v.filter(x=>x===line).length,aboveFrequency:v.filter(x=>x>line).length/n,belowFrequency:v.filter(x=>x<line).length/n,pushFrequency:v.filter(x=>x===line).length/n,meanMargin:average-line}:null};
}
function shootingVolume(a){
 const observed=a.filter(r=>r.shooting!==undefined),n=observed.length;
 if(n<5||n!==a.length)return {status:'INSUFFICIENT_SHOOTING_EVIDENCE',games:a.length,observedGames:n,attempts:null,per40:null,conversion:null};
 const minutes=observed.reduce((sum,r)=>sum+r.minutes,0);
 const totals=Object.fromEntries(['fgMade','fgAttempts','threeMade','threeAttempts','ftMade','ftAttempts'].map(k=>[k,observed.reduce((sum,r)=>sum+r.shooting[k],0)]));
 const attempts={fieldGoals:totals.fgAttempts,twos:totals.fgAttempts-totals.threeAttempts,threes:totals.threeAttempts,freeThrows:totals.ftAttempts};
 const divide=(a,b)=>b?a/b:null;
 return {status:'OBSERVED_SHOOTING_VOLUME',games:a.length,observedGames:n,attempts:Object.fromEntries(Object.entries(attempts).map(([k,v])=>[k,v/n])),per40:Object.fromEntries(Object.entries(attempts).map(([k,v])=>[k,40*v/minutes])),conversion:{fieldGoals:divide(totals.fgMade,totals.fgAttempts),twos:divide(totals.fgMade-totals.threeMade,attempts.twos),threes:divide(totals.threeMade,totals.threeAttempts),freeThrows:divide(totals.ftMade,totals.ftAttempts)}};
}
function features(a,stat,before){
 return traits.windowFeatures(dims[stat].map(k=>({stat:k,records:a.map(r=>({gameId:r.gameId,date:r.date,team:r.team,opp:r.opponent,minutes:r.minutes,value:STATS[k](r)}))})),dims[stat],{before,scale:40});
}
function createResearch(rows,{teamEvidence,liveEvidence}={}){
 if(!Array.isArray(rows)||rows.some(r=>!r||!date(r.date)||!id(r.team)||!id(r.opponent)||!Number.isFinite(r.minutes)||r.minutes>90))return {run:()=>fail('HISTORY_INVALID')};
 const checked=profiles(rows);if(checked.status==='UNAVAILABLE')return {run:()=>fail(checked.reason)};
 const byPlayer=new Map();for(const r of rows){const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}for(const a of byPlayer.values())a.sort(order);
 const opponentIndex=buildOpponentIndex(rows,teamEvidence);
 function run({playerKey,stat,line,asOf,opponent=null,customMinutes=null,gameId=null,asOfTime=null}={}){
  if(typeof playerKey!=='string'||!/^ncaab:espn:[1-9]\d*$/.test(playerKey)||!Object.hasOwn(STATS,stat)||!Number.isFinite(line)||line<0||!date(asOf)||opponent!==null&&!id(opponent)||customMinutes!==null&&(!Number.isFinite(customMinutes)||customMinutes<0||customMinutes>40))return fail('INVALID_INPUT');
  const own=(byPlayer.get(playerKey)??[]).filter(r=>r.date<asOf);if(!own.length)return fail('PLAYER_HISTORY_UNAVAILABLE');
  const read=STATS[stat],c=current(own),recent=c.slice(-5),previous=c.slice(-10,-5),last=c.at(-1);
  if(opponent===last.team)return fail('OPPONENT_EQUALS_LAST_TEAM');
  const sample=a=>summarize(a,read,line),all=sample(own),role=sample(c),r5=sample(recent),r10=sample(c.slice(-10)),p5=sample(previous),h2h=opponent===null?null:sample(c.filter(r=>r.opponent===opponent));
  const comparable=r5.status==='OBSERVED'?sample(c.filter(r=>Math.abs(r.minutes-r5.minutes)<=r5.minutes*.2)):null;
  const ref=[['currentTeam',role],['allHistory',all],['recent5',r5],['recent10',r10],['headToHead',h2h],['comparableWorkload',comparable]].filter(([,s])=>s?.status==='OBSERVED').map(([id,s])=>({id,value:s.average,games:s.games,side:s.average>line?'ABOVE':s.average<line?'BELOW':'AT_LINE',kind:'OBSERVED'}));
  const conflicts=[];for(let i=0;i<ref.length;i++)for(let j=i+1;j<ref.length;j++)if(new Set([ref[i].side,ref[j].side]).has('ABOVE')&&new Set([ref[i].side,ref[j].side]).has('BELOW'))conflicts.push({references:[ref[i].id,ref[j].id],gap:Math.abs(ref[i].value-ref[j].value)});
  const sorted=c.slice(-10).map(read).sort((a,b)=>a-b),range=sorted.length>=8?{low:sorted[Math.floor((sorted.length-1)*.1)],high:sorted[Math.ceil((sorted.length-1)*.9)],kind:'OBSERVED_HISTORICAL_RANGE'}:null;
  const change=r5.status==='OBSERVED'&&p5.status==='OBSERVED'?{minutesDelta:r5.minutes-p5.minutes,productionDelta:r5.average-p5.average,perMinuteDelta:r5.perMinute-p5.perMinute}:null;
  const shotCurrent=shootingVolume(c),shotRecent=shootingVolume(recent),shotPrevious=shootingVolume(previous),shotOpponent=opponent===null?null:shootingVolume(c.filter(r=>r.opponent===opponent));
  const shotChange=shotRecent.status==='OBSERVED_SHOOTING_VOLUME'&&shotPrevious.status==='OBSERVED_SHOOTING_VOLUME'?Object.fromEntries(Object.keys(shotRecent.per40).map(k=>[k,shotRecent.per40[k]-shotPrevious.per40[k]])):null;
  const deepDive={...safe,status:role.status==='OBSERVED'?'DESCRIPTIVE_HISTORY':'INSUFFICIENT_CURRENT_TEAM_HISTORY',historicalTeam:last.team,teamBoundaryDetected:c.length!==own.length,all,currentTeam:role,recent5:r5,recent10:r10,previous5:p5,headToHead:h2h,comparableWorkload:comparable,usage:{minutes:role.minutes,perMinute:role.perMinute,change,verifiedRole:false,opportunityQuality:null,shootingVolume:{currentTeam:shotCurrent,recent5:shotRecent,previous5:shotPrevious,headToHead:shotOpponent,per40Change:shotChange,teamUsageRate:null,shotQuality:null,kind:'OBSERVED_SHOOTING_ATTEMPTS_NOT_POSSESSION_SHARE_OR_SHOT_QUALITY'}},venue:{home:sample(c.filter(r=>r.venueSide==='home')),away:sample(c.filter(r=>r.venueSide==='away'))},references:ref,conflicts,referenceSpan:ref.length?{low:Math.min(...ref.map(r=>r.value)),high:Math.max(...ref.map(r=>r.value)),kind:'OBSERVED_REFERENCE_SPAN_NOT_PREDICTION_INTERVAL'}:null,observedRange:range,limitations:['Current team is historical, not a verified rotation or position.','Historical frequencies are not forecast probabilities.','Observed appearances may be incomplete.']};
  const workload=[];
  if(r10.status==='OBSERVED'){
   const v=c.slice(-10).map(r=>r.minutes);
   for(const [label,minutes] of [['Observed lower minutes',Math.min(...v)],['Observed average minutes',mean(v)],['Observed upper minutes',Math.max(...v)],...(customMinutes===null?[]:[['Custom regulation minutes',customMinutes]])])workload.push({label,minutes,estimate:minutes*r10.perMinute,kind:'CONDITIONAL'});
  }
  const scenarios={...safe,status:workload.length?'HYPOTHETICAL_MINUTES_ONLY':'INSUFFICIENT_CURRENT_TEAM_HISTORY',references:workload,range:workload.length?{low:Math.min(...workload.map(r=>r.estimate)),high:Math.max(...workload.map(r=>r.estimate)),kind:'CONDITIONAL'}:null,historicalGameScript:historicalScript(c,sample),liveContext:liveContext(liveEvidence,{playerKey,team:last.team,opponent,gameId,asOf,asOfTime}),adjustment:null,limitations:['Minutes are assumptions, not confirmed playing time.','Opponent pace and live availability unavailable.']};
  const playerFeatures=features(c.slice(-10),stat,asOf),matched=[],opponentRows=[];
  const playerArchetype=upgrade.archetype(c,asOf),styleMatched=[],styleFunnel={compared:0,matched:0};
  const peerFunnel={opponentAppearances:0,baselineEligible:0,featuresEligible:0,workloadEligible:0,traitMatched:0};
  if(opponent!==null){
   for(const [key,history] of byPlayer){
    if(key===playerKey)continue;
    const prior=history.filter(r=>r.date<asOf);
    for(let i=0;i<prior.length;i++){
     const g=prior[i];if(g.opponent!==opponent)continue;
     opponentRows.push(g);peerFunnel.opponentAppearances++;
     if(playerFeatures.status!=='OBSERVED_FEATURES')continue;
     const base=current(prior.slice(0,i).filter(r=>r.date<g.date)).slice(-10);
     if(base.length<5||base.at(-1).team!==g.team)continue;
     peerFunnel.baselineEligible++;
     const f=features(base,stat,g.date);
     if(f.status!=='OBSERVED_FEATURES')continue;
     peerFunnel.featuresEligible++;
     if(Math.abs(f.averageMinutes-playerFeatures.averageMinutes)>5)continue;
     peerFunnel.workloadEligible++;
     const tolerances=Object.fromEntries(dims[stat].map(k=>[k,Math.max(floors[k],playerFeatures.rates[k]*.3)]));
     if(!traits.compare(playerFeatures,f,tolerances).matches)continue;
     peerFunnel.traitMatched++;
     const match={playerKey:key,gameId:g.gameId,value:read(g),baseline:mean(base.map(read)),minutes:g.minutes};matched.push(match);
     const cmp=upgrade.compareStyle(playerArchetype,upgrade.archetype(base,g.date));if(cmp.status==='STYLE_COMPARED')styleFunnel.compared++;if(cmp.matches){styleFunnel.matched++;styleMatched.push(match);}
    }
   }
  }
  const players=new Set(matched.map(r=>r.playerKey)).size,games=new Set(matched.map(r=>r.gameId)).size,ready=matched.length>=15&&players>=5&&games>=5;
  const oppGames=new Set(opponentRows.map(r=>r.gameId)).size,oppPlayers=new Set(opponentRows.map(r=>r.playerKey)).size;
  const weekday=r=>[0,6].includes(new Date(r.date+'T12:00:00Z').getUTCDay())?'weekend':'weekday';
  const traitMatch={...safe,status:opponent===null?'OPPONENT_UNAVAILABLE':playerFeatures.status!=='OBSERVED_FEATURES'?'INSUFFICIENT_PLAYER_TRAITS':ready?'DESCRIPTIVE_TRAIT_MATCH':'INSUFFICIENT_PEER_SAMPLE',opponent,playerFeatures,headToHead:h2h,opponentGameContext:opponentContext(opponentIndex,opponent,stat,asOf),peerFunnel,peerSample:{appearances:matched.length,players,games,average:ready?mean(matched.map(r=>r.value)):null,meanDelta:ready?mean(matched.map(r=>r.value-r.baseline)):null},opponentObserved:{games:oppGames,players:oppPlayers,appearances:opponentRows.length,average:oppGames>=5&&oppPlayers>=5?mean(opponentRows.map(read)):null,kind:'OBSERVED_OPPOSING_PLAYER_APPEARANCES_NOT_TEAM_TOTAL'},calendar:{weekday:sample(c.filter(r=>weekday(r)==='weekday')),weekend:sample(c.filter(r=>weekday(r)==='weekend')),...calendarSplits(c,sample),birthday:null},conferenceStrength:null,automaticAdjustment:null,limitations:['Workload and multi-stat per-40 rates are proxies, not verified defensive assignments.','Opponent sample is incomplete and not team defensive efficiency.','Conference schedule strength, player positions and birthdays unverified.']};
  const stylePeers=upgrade.styleSample(styleMatched),relative=upgrade.relativeOpponent(opponentIndex,opponent,stat,asOf),timing=upgrade.appearanceGaps(c,asOf,sample);
  traitMatch.upgradedEvidence={playerArchetype,styleFunnel,stylePeers,relativeOpponent:relative,appearanceTiming:timing,reliability:upgrade.reliability({style:playerArchetype,stylePeers,relative,peer:traitMatch.peerSample,source:traitMatch.opponentGameContext?.sourceTeamContext?.all,calendar:timing}),automaticAdjustment:null};
  const references=[],ranges=[],missing=['FULL_SEASON_COVERAGE','CONFIRMED_ROTATION','CONFERENCE_STRENGTH','LIVE_CONTEXT','INDEPENDENT_CALIBRATION','VERIFIED_MARKET_LINE'],flags=[];
  for(const x of ref)references.push({method:'Deep Dive',label:x.id,value:x.value,kind:'HISTORICAL'});
  if(range)ranges.push({source:'Observed current-team history',...range,kind:'OBSERVED'});
  for(const x of workload)references.push({method:'Scenarios',label:x.label,value:x.estimate,kind:'CONDITIONAL'});
  if(scenarios.range)ranges.push({source:'Hypothetical minutes',...scenarios.range});
  if(ready)references.push({method:'Trait Match',label:'Observed matched opposing players',value:traitMatch.peerSample.average,kind:'HISTORICAL'});
  if(conflicts.length)flags.push('NCAAB_OBSERVED_CONFLICT');
  if(role.status!=='OBSERVED')missing.push('CURRENT_TEAM_SAMPLE');
  if(!h2h||h2h.status!=='OBSERVED')missing.push('DIRECT_OPPONENT_SAMPLE');
  if(!ready)missing.push('COMPARABLE_PLAYER_SAMPLE');
  return {...report({sport:'NCAAB',playerKey,stat,line,references,ranges,missing,flags}),asOf,opponent,deepDive,scenarios,traitMatch,evidenceDependence:{independentMethods:false,combinedScore:null}};
 }
 return {run};
}
module.exports={createResearch};
