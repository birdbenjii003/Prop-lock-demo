(function(root){'use strict';const modules={
"./research-evidence-core.js":function(module,exports,require){
'use strict';
(function(root){
const methods=['Deep Dive','Scenarios','Trait Match'];
function report({sport,playerKey,stat,line,references=[],ranges=[],missing=[],flags=[]}={}){
 const disabled={projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null};
 const fail=reason=>({status:'UNAVAILABLE',reason,...disabled});
 if(typeof sport!=='string'||!sport.trim()||typeof playerKey!=='string'||!playerKey.trim()||typeof stat!=='string'||!stat.trim()||!Number.isFinite(line)||line<0||![references,ranges,missing,flags].every(Array.isArray))return fail('INVALID_CONTRACT');
 const refs=[],bands=[],keys=new Set();
 for(const r of references){
  if(!methods.includes(r?.method)||typeof r.label!=='string'||!r.label.trim()||!Number.isFinite(r.value)||r.value<0||!['HISTORICAL','CONDITIONAL'].includes(r.kind))return fail('INVALID_REFERENCE');
  const key=JSON.stringify([r.method,r.kind,r.label]);if(keys.has(key))return fail('DUPLICATE_REFERENCE');keys.add(key);
  refs.push({method:r.method,label:r.label,value:r.value,kind:r.kind,relation:r.value>line?'ABOVE':r.value<line?'BELOW':'EQUAL'});
 }
 for(const r of ranges){
  if(typeof r?.source!=='string'||!r.source.trim()||!Number.isFinite(r.low)||!Number.isFinite(r.high)||r.low<0||r.low>r.high||!['OBSERVED','CONDITIONAL','HISTORICAL_INTERVAL'].includes(r.kind))return fail('INVALID_RANGE');
  bands.push({source:r.source,kind:r.kind,low:r.low,high:r.high});
 }
 if([...missing,...flags].some(x=>typeof x!=='string'||!x.trim()))return fail('INVALID_DIAGNOSTIC');
 const conflicts=new Set(flags),gaps=new Set(missing);
 const historical=refs.filter(r=>r.kind==='HISTORICAL'),conditional=refs.filter(r=>r.kind==='CONDITIONAL');
 const straddles=a=>a.some(r=>r.relation==='ABOVE')&&a.some(r=>r.relation==='BELOW');
 if(straddles(historical))conflicts.add('HISTORICAL_REFERENCES_STRADDLE_LINE');
 if(straddles(conditional))conflicts.add('CONDITIONAL_REFERENCES_STRADDLE_LINE');
 if(historical.some(r=>r.relation==='ABOVE')&&conditional.some(r=>r.relation==='BELOW')||historical.some(r=>r.relation==='BELOW')&&conditional.some(r=>r.relation==='ABOVE'))conflicts.add('HISTORICAL_CONDITIONAL_DISAGREEMENT');
 for(const method of methods)if(!refs.some(r=>r.method===method))gaps.add('MISSING_METHOD_REFERENCE:'+method);
 return {status:!historical.length?'INSUFFICIENT_HISTORICAL_EVIDENCE':conflicts.size?'CONFLICTING_DESCRIPTIVE_EVIDENCE':gaps.size?'PARTIAL_DESCRIPTIVE_EVIDENCE':'DESCRIPTIVE_EVIDENCE',sport,playerKey,stat,line,references:refs,ranges:bands,flags:[...conflicts],missing:[...gaps],...disabled};
}
if(typeof module!=='undefined')module.exports={report};else root.researchEvidenceCore={report};
})(typeof window!=='undefined'?window:null);

},
"./mlb-history-foundation.cjs":function(module,exports,require){
'use strict';
const id=x=>Number.isSafeInteger(x)&&x>0;
const count=x=>Number.isSafeInteger(x)&&x>=0;
function outs(ip){if(typeof ip!=='string'||!/^\d+\.[012]$/.test(ip))return null;const [a,b]=ip.split('.').map(Number);return a*3+b;}
function schedule(raw){
 const games=[],seen=new Set();
 if(!Array.isArray(raw?.dates))throw Error('Missing schedule dates');
 for(const d of raw.dates){if(!Array.isArray(d.games))throw Error('Missing games');for(const g of d.games){
 if(g.gameType!=='R'||g.status?.abstractGameState!=='Final'||g.status?.codedGameState!=='F')continue;
 const home=g.teams?.home?.team?.id,away=g.teams?.away?.team?.id;
 if(!id(g.gamePk)||!id(home)||!id(away)||home===away||seen.has(g.gamePk)||!/^\d{4}-\d{2}-\d{2}$/.test(g.officialDate)||!Number.isFinite(Date.parse(g.officialDate))||new Date(g.officialDate).toISOString().slice(0,10)!==g.officialDate)throw Error('Invalid final game identity');
 seen.add(g.gamePk);games.push({gameId:g.gamePk,date:g.officialDate,home,away});
 }}
 return games.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId-b.gameId);
}
function normalize(raw,g){
 const rows=[],seen=new Set(),withheld=[];
 if(!id(g?.gameId)||!id(g.home)||!id(g.away)||g.home===g.away)throw Error('Invalid game');
 for(const side of ['home','away']){
 const t=raw?.teams?.[side],team=g[side],opponent=g[side==='home'?'away':'home'];
 if(t?.team?.id!==team||!t.players||!Array.isArray(t.batters)||!Array.isArray(t.pitchers))throw Error('Box score team or participation mismatch');
 for(const [role,list] of [['BATTER',t.batters],['PITCHER',t.pitchers]])for(const playerId of list){
 const p=t.players['ID'+playerId],key=playerId+':'+role;
 if(!id(playerId)||p?.person?.id!==playerId||typeof p.person.fullName!=='string'||!p.person.fullName.trim()||seen.has(key))throw Error('Player identity conflict');
 seen.add(key);
 const s=p.stats?.[role==='BATTER'?'batting':'pitching'];
 if(!s){withheld.push({playerId,role,reason:'STATS_MISSING'});continue;}
 if(typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length===0){withheld.push({playerId,role,reason:'EMPTY_STAT_EVIDENCE',emptyStats:true,opportunityState:'UNKNOWN'});continue;}
 const stats=role==='BATTER'?{plateAppearances:s.plateAppearances,atBats:s.atBats,hits:s.hits,totalBases:s.totalBases,homeRuns:s.homeRuns,runs:s.runs,rbi:s.rbi,walks:s.baseOnBalls,strikeouts:s.strikeOuts,stolenBases:s.stolenBases}:{outs:outs(s.inningsPitched),battersFaced:s.battersFaced,strikeouts:s.strikeOuts,hitsAllowed:s.hits,walksAllowed:s.baseOnBalls,earnedRuns:s.earnedRuns};
 const issues=Object.entries(stats).filter(([,v])=>!count(v)).map(([field,v])=>({field,kind:field==='outs'?'INVALID_INNINGS':v===undefined?'MISSING':v===null?'NULL':typeof v!=='number'?'WRONG_TYPE':'INVALID_COUNT'}));
 if(role==='BATTER'){
  for(const [a,b] of [['hits','atBats'],['atBats','plateAppearances'],['homeRuns','hits'],['hits','totalBases']])if(count(stats[a])&&count(stats[b])&&stats[a]>stats[b])issues.push({field:a+':'+b,kind:'RELATION_CONFLICT'});
  if(count(stats.totalBases)&&count(stats.hits)&&stats.totalBases>4*stats.hits)issues.push({field:'totalBases:hits',kind:'RELATION_CONFLICT'});
 }else if(count(stats.strikeouts)&&count(stats.battersFaced)&&stats.strikeouts>stats.battersFaced)issues.push({field:'strikeouts:battersFaced',kind:'RELATION_CONFLICT'});
 if(issues.length){withheld.push({playerId,role,reason:'STAT_FIELDS_INVALID',issues,sourceKeys:Object.keys(s).sort(),opportunityState:role==='BATTER'?(count(s.plateAppearances)?s.plateAppearances===0?'ZERO':'POSITIVE':'UNKNOWN'):(count(s.battersFaced)?s.battersFaced===0?'ZERO':'POSITIVE':'UNKNOWN'),emptyStats:Object.keys(s).length===0});continue;}
 // A listed batter with zero plate appearances is not a zero-hit opportunity.
 if(role==='BATTER'&&stats.plateAppearances===0){withheld.push({playerId,role,reason:'NO_PLATE_APPEARANCES'});continue;}
 if(role==='PITCHER'&&stats.battersFaced===0){withheld.push({playerId,role,reason:'NO_BATTERS_FACED'});continue;}
 const pitchingRole=role==='PITCHER'?(s.gamesStarted===1?'STARTER':s.gamesStarted===0?'RELIEVER':null):null;
 const throwsHand=['L','R'].includes(p.person.pitchHand?.code)?p.person.pitchHand.code:null;
 rows.push({pitchingRole,throwsHand,venueSide:side,sport:'MLB',playerKey:'mlb:'+playerId,playerId,name:p.person.fullName,role,gameId:String(g.gameId),date:g.date,team:String(team),opp:String(opponent),stats});
 }}
 return {rows,withheld};
}
module.exports={schedule,normalize,outs};

},
"./mlb-coverage-collector.cjs":function(module,exports,require){
'use strict';
const {normalize}=require('./mlb-history-foundation.cjs');
const TEAMS=[108,109,110,111,112,113,114,115,116,117,118,119,120,121,133,134,135,136,137,138,139,140,141,142,143,144,145,146,147,158];
async function collect(games,{load,cache=new Map(),limit=24}={}){
 if(!Array.isArray(games)||typeof load!=='function'||!Number.isInteger(limit)||limit<0||limit>24||new Set(games.map(g=>g.gameId)).size!==games.length)throw Error('Invalid collection inputs');
 if(games.some(g=>!Number.isSafeInteger(g.gameId)||g.gameId<=0||!TEAMS.includes(g.home)||!TEAMS.includes(g.away)||g.home===g.away))throw Error('Invalid team or game identity');
 const counts=Object.fromEntries(TEAMS.map(t=>[t,0])),accepted=[],withheld=[],completed=[],missing=[],failures=[];
 let requests=0,reused=0;
 const pending=[];
 function accept(g,raw){
  const x=normalize(raw,g);
  for(const t of [g.home,g.away])for(const role of ['BATTER','PITCHER'])if(!x.rows.some(r=>r.team===String(t)&&r.role===role))throw Error('Incomplete team role evidence');
  counts[g.home]++;counts[g.away]++;completed.push(g.gameId);accepted.push(...x.rows);withheld.push(...x.withheld.map(w=>({...w,gameId:g.gameId})));
 }
 for(const g of games){
  const entry=cache.get(g.gameId);
  if(entry&&entry.game?.date===g.date&&entry.game.home===g.home&&entry.game.away===g.away&&entry.game.gameId===g.gameId){
   try{accept(g,entry.raw);reused++;continue;}catch(e){cache.delete(g.gameId);}
  }
  pending.push(g);
 }
 while(pending.length&&requests<limit){
  const score=g=>(counts[g.home]===0?1000:0)+(counts[g.away]===0?1000:0)-counts[g.home]-counts[g.away];
  pending.sort((a,b)=>score(b)-score(a)||a.date.localeCompare(b.date)||a.gameId-b.gameId);
  const g=pending.shift();requests++;
  try{const raw=await load(g);accept(g,raw);cache.set(g.gameId,{game:g,raw});}catch(e){failures.push({gameId:g.gameId,reason:String(e.message||e).slice(0,200)});}
 }
 const done=new Set(completed);
 for(const g of games)if(!done.has(g.gameId))missing.push(g.gameId);
 if(new Set(accepted.map(r=>[r.playerKey,r.gameId,r.role].join(':'))).size!==accepted.length)throw Error('Duplicate collected rows');
 const depth=new Map();
 for(const r of accepted){const key=r.playerKey+':'+r.role;depth.set(key,(depth.get(key)||0)+1);}
 return {rows:accepted,withheld,completed,missing,failures,requests,reused,teamGames:counts,teamsCovered:TEAMS.filter(t=>counts[t]>0).length,playerRoleDepth:Object.fromEntries([5,10,20].map(n=>[n,[...depth.values()].filter(v=>v>=n).length])),observedScheduleFullyCollected:missing.length===0&&games.length>0,seasonCompletenessVerified:false};
}
module.exports={collect,TEAMS};

},
"./mlb-game-feed.cjs":function(module,exports,require){
'use strict';
const id=x=>Number.isSafeInteger(x)&&x>0;
const hand=x=>['L','R'].includes(x)?x:null;
function parse(feed,g){
 const d=feed?.gameData,p=feed?.liveData?.plays?.allPlays;
 if(feed?.gamePk!==g.gameId||d?.teams?.home?.id!==g.home||d?.teams?.away?.id!==g.away||d?.datetime?.officialDate!==g.date||d?.status?.abstractGameState!=='Final'||!Array.isArray(p))throw Error('Game feed identity or completion mismatch');
 const encounters=[],seen=new Set(),withheld={incomplete:0,identity:0,hand:0},pitchTypes={};
 for(const play of p){
  if(play?.about?.isComplete!==true){withheld.incomplete++;continue;}
  const m=play.matchup,index=play.about.atBatIndex,top=play.about.isTopInning;
  if(!id(m?.batter?.id)||!id(m?.pitcher?.id)||!Number.isInteger(index)||index<0||typeof top!=='boolean'||typeof play.result?.eventType!=='string'){withheld.identity++;continue;}
  if(seen.has(index))throw Error('Duplicate completed encounter');seen.add(index);
  const pitchHand=hand(m.pitchHand?.code),batSide=hand(m.batSide?.code);
  if(!pitchHand||!batSide)withheld.hand++;
  const pitches=[];
  for(const e of play.playEvents||[]){
   if(e.isPitch!==true)continue;
   const type=typeof e.details?.type?.code==='string'&&/^[A-Z0-9]{1,4}$/.test(e.details.type.code)?e.details.type.code:null;
   const speed=Number.isFinite(e.pitchData?.startSpeed)&&e.pitchData.startSpeed>0&&e.pitchData.startSpeed<=120?e.pitchData.startSpeed:null;
   pitches.push({type,speed});
   if(type)pitchTypes[type]=(pitchTypes[type]||0)+1;
  }
  encounters.push({gameId:g.gameId,date:g.date,index,batterId:m.batter.id,pitcherId:m.pitcher.id,battingTeam:top?g.away:g.home,pitchingTeam:top?g.home:g.away,pitchHand,batSide,eventType:play.result.eventType,pitches});
 }
 return {encounters,withheld,pitchTypes,venueId:id(d.venue?.id)?d.venue.id:null,weather:{condition:typeof d.weather?.condition==='string'?d.weather.condition:null,temp:typeof d.weather?.temp==='string'||Number.isFinite(d.weather?.temp)?d.weather.temp:null,wind:typeof d.weather?.wind==='string'?d.weather.wind:null},limitations:['Completed encounter records are not yet official plate appearance denominators.','Pitch type and velocity are observed metadata, not calibrated traits.']};
}
function starterHands(parsed,rows){
 const hands=new Map();
 for(const e of parsed.encounters){
  const key=JSON.stringify([e.gameId,e.pitcherId,e.pitchingTeam]);const a=hands.get(key)||new Set();a.add(e.pitchHand);hands.set(key,a);
 }
 return rows.filter(r=>r.role==='PITCHER'&&r.pitchingRole==='STARTER').map(r=>{
  const a=hands.get(JSON.stringify([Number(r.gameId),r.playerId,Number(r.team)]));
  return {...r,throwsHand:a?.size===1&&['L','R'].includes([...a][0])?[...a][0]:null};
 });
}
module.exports={parse,starterHands};

},
"./mlb-encounter-reconciliation.cjs":function(module,exports,require){
'use strict';
const hitBases={single:1,double:2,triple:3,home_run:4};
const ab=new Set(['single','double','triple','home_run','field_out','force_out','grounded_into_double_play','field_error','fielders_choice','fielders_choice_out','strikeout','strikeout_double_play','double_play','triple_play','other_out']);
const nonAb=new Set(['walk','intent_walk','hit_by_pitch','sac_fly','sac_bunt','sac_fly_double_play','sac_bunt_double_play','catcher_interf']);
const runningOnly=new Set(['caught_stealing_2b','pickoff_caught_stealing_2b','pickoff_1b']);
function reconcile(rows,encounters){
 const results=[];
 for(const r of rows.filter(r=>r.role==='BATTER')){
  const plays=encounters.filter(e=>String(e.gameId)===r.gameId&&e.date===r.date&&e.batterId===r.playerId&&String(e.battingTeam)===r.team&&String(e.pitchingTeam)===r.opp);
  const counts={plateAppearances:0,atBats:0,hits:0,totalBases:0,homeRuns:0,walks:0,strikeouts:0},unknown={},indices=new Set();let duplicate=false;
  for(const e of plays){
   if(indices.has(e.index)){duplicate=true;continue;}indices.add(e.index);
   const t=e.eventType;
   if(runningOnly.has(t))continue;
   if(!ab.has(t)&&!nonAb.has(t)){unknown[t]=(unknown[t]||0)+1;continue;}
   counts.plateAppearances++;
   if(ab.has(t))counts.atBats++;
   if(Object.hasOwn(hitBases,t)){counts.hits++;counts.totalBases+=hitBases[t];}
   if(t==='home_run')counts.homeRuns++;
   if(t==='walk'||t==='intent_walk')counts.walks++;
   if(t==='strikeout'||t==='strikeout_double_play')counts.strikeouts++;
  }
  const mismatches=Object.keys(counts).filter(k=>counts[k]!==r.stats[k]).map(k=>({field:k,observed:counts[k],official:r.stats[k]}));
  const status=!duplicate&&!Object.keys(unknown).length&&!mismatches.length&&plays.length>0?'COUNTS_RECONCILED':'WITHHELD';
  results.push({gameId:r.gameId,playerKey:r.playerKey,team:r.team,status,counts,unknown,mismatches,duplicate});
 }
 return results;
}
function handRates(rows,encounters){
 const reconciled=reconcile(rows,encounters),groups={L:[],R:[]};let excluded=0,unknownHands=0;
 for(const r of rows.filter(r=>r.role==='BATTER')){
  const result=reconciled.find(x=>x.gameId===r.gameId&&x.playerKey===r.playerKey&&x.team===r.team);
  if(result?.status!=='COUNTS_RECONCILED'){excluded++;continue;}
  for(const e of encounters.filter(e=>String(e.gameId)===r.gameId&&e.date===r.date&&e.batterId===r.playerId&&String(e.battingTeam)===r.team&&String(e.pitchingTeam)===r.opp)){
   if(!ab.has(e.eventType)&&!nonAb.has(e.eventType))continue;
   if(!['L','R'].includes(e.pitchHand)){unknownHands++;continue;}
   groups[e.pitchHand].push(e);
  }
 }
 return {excludedGames:excluded,unknownHands,scope:'RECONCILED_BATTING_OUTCOMES_BY_RECORDED_PITCHER_HAND',splits:Object.fromEntries(Object.entries(groups).map(([h,a])=>{
  const atBats=a.filter(e=>ab.has(e.eventType)).length,hits=a.filter(e=>Object.hasOwn(hitBases,e.eventType)).length,games=new Set(a.map(e=>e.gameId)).size;
  const enough=atBats>=20&&games>=5;
  return [h,{plateAppearances:a.length,atBats,hits,games,status:enough?'OBSERVED_RATE':'INSUFFICIENT_SAMPLE',battingAverage:enough?hits/atBats:null}];
 }))};
}
module.exports={reconcile,handRates};

},
"./mlb-advanced-evidence.cjs":function(module,exports,require){
'use strict';
const {parse,starterHands}=require('./mlb-game-feed.cjs');
const {normalize}=require('./mlb-history-foundation.cjs');
const {reconcile,handRates}=require('./mlb-encounter-reconciliation.cjs');
function prepare(feed,g){
 const parsed=parse(feed,g),raw=feed.liveData.boxscore,box=normalize(raw,g);
 const key=(id,team)=>id+':'+team;
 const batters=new Set(box.rows.filter(r=>r.role==='BATTER').map(r=>key(r.playerId,r.team)));
 const pitchers=new Set(box.rows.filter(r=>r.role==='PITCHER').map(r=>key(r.playerId,r.team)));
 const encounters=parsed.encounters.filter(e=>batters.has(key(e.batterId,e.battingTeam))&&pitchers.has(key(e.pitcherId,e.pitchingTeam)));
 const evidence={...parsed,encounters,gameId:g.gameId,date:g.date,unmatched:parsed.encounters.length-encounters.length};
 evidence.reconciliation=reconcile(box.rows,encounters);
 const hands=starterHands(evidence,box.rows);
 const byId=new Map(hands.map(r=>[key(r.playerId,r.team),r.throwsHand]));
 return {raw,evidence,rows:box.rows.map(r=>r.pitchingRole==='STARTER'?{...r,throwsHand:byId.get(key(r.playerId,r.team))??null}:r)};
}
function advanced(rows,feeds,{playerKey,role,stat,asOf,opponent,pitchingRole}){
 const own=rows.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf&&(!pitchingRole||r.pitchingRole===pitchingRole));
 const games=new Map(own.map(r=>[Number(r.gameId),r]));
 const eligible=feeds.filter(f=>games.has(f.gameId)&&f.date===games.get(f.gameId).date);
 if(new Set(eligible.map(f=>f.gameId)).size!==eligible.length)return {status:'UNAVAILABLE',reason:'DUPLICATE_FEED'};
 const plays=eligible.flatMap(f=>f.encounters.filter(e=>e.gameId===f.gameId&&e.date===f.date&&(role==='BATTER'?e.batterId===games.get(f.gameId).playerId&&String(e.battingTeam)===games.get(f.gameId).team:e.pitcherId===games.get(f.gameId).playerId&&String(e.pitchingTeam)===games.get(f.gameId).team)));
 const reconciled=role==='BATTER'?eligible.flatMap(f=>(f.reconciliation||[]).filter(r=>r.playerKey===playerKey&&r.gameId===String(f.gameId)&&r.team===games.get(f.gameId).team)):[];
 const rates=role==='BATTER'?handRates(own.filter(r=>eligible.some(f=>String(f.gameId)===r.gameId)),plays):null;
 const hits=new Set(['single','double','triple','home_run']);
 const group=a=>({completedEncounters:a.length,observedHitEvents:a.filter(e=>hits.has(e.eventType)).length,observedStrikeoutEvents:a.filter(e=>['strikeout','strikeout_double_play'].includes(e.eventType)).length});
 const matchups=Object.fromEntries(['L','R'].map(h=>[h,group(plays.filter(e=>(role==='BATTER'?e.pitchHand:e.batSide)===h))]));
 const opponentPlays=plays.filter(e=>String(role==='BATTER'?e.pitchingTeam:e.battingTeam)===opponent);
 const pitches=plays.flatMap(e=>e.pitches),types={};
 for(const p of pitches){if(!p.type)continue;const a=types[p.type]||{count:0,velocityCount:0,sum:0};a.count++;if(Number.isFinite(p.speed)){a.velocityCount++;a.sum+=p.speed;}types[p.type]=a;}
 const pitchProfile=Object.fromEntries(Object.entries(types).map(([k,a])=>[k,{count:a.count,velocityCount:a.velocityCount,meanVelocity:a.velocityCount>=10?a.sum/a.velocityCount:null}]));
 const weather=eligible.map(f=>({gameId:f.gameId,venueId:f.venueId,weather:f.weather,observedValue:stat==='hitsRunsRbi'?games.get(f.gameId).stats.hits+games.get(f.gameId).stats.runs+games.get(f.gameId).stats.rbi:games.get(f.gameId).stats[stat]}));
 return {status:eligible.length?'DESCRIPTIVE_FEED_EVIDENCE':'UNAVAILABLE',coverage:{games:eligible.length,observedGames:own.length,complete:false},deepDive:{handRates:rates,matchups,opponent:group(opponentPlays),completedEncounters:plays.length,reconciliation:{checkedGames:reconciled.length,reconciledGames:reconciled.filter(r=>r.status==='COUNTS_RECONCILED').length,withheldGames:reconciled.filter(r=>r.status!=='COUNTS_RECONCILED').length,rateEnabled:rates!==null&&Object.values(rates.splits).some(s=>s.status==='OBSERVED_RATE')}},scenarios:{historicalConditions:weather,adjustment:null},traitMatch:{pitchProfile,pitches:pitches.length,similarityEnabled:false},limitations:['Raw encounter counts are not official plate appearances. Batting averages are restricted to reconciled outcomes by recorded pitcher hand; no prop probability is inferred.','Pitch metadata belongs to the recorded play; mid-encounter substitutions can affect attribution.','Weather and venue observations are not causal adjustments.','Pitch profiles are descriptive, not validated comparable-player traits.']};
}
module.exports={prepare,advanced};

},
"./mlb-baseball-context.cjs":function(module,exports,require){
'use strict';
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const value=(r,stat)=>stat==='hitsRunsRbi'?r.stats.hits+r.stats.runs+r.stats.rbi:r.stats[stat];
const exp=r=>r.stats[r.role==='BATTER'?'plateAppearances':'battersFaced'];
function summarize(rows,stat,line,min=5){
 const eligible=rows.length>=min;
 return {status:eligible?'OBSERVED_SPLIT':'INSUFFICIENT_SAMPLE',games:rows.length,average:eligible?mean(rows.map(r=>value(r,stat))):null,averageOpportunity:eligible?mean(rows.map(exp)):null,above:rows.filter(r=>value(r,stat)>line).length,below:rows.filter(r=>value(r,stat)<line).length,equal:rows.filter(r=>value(r,stat)===line).length};
}
function context(rows,{playerKey,role,stat,line,asOf,opponent}){
 const prior=rows.filter(r=>r.role===role&&r.date<asOf);
 const own=prior.filter(r=>r.playerKey===playerKey);
 const splits={home:summarize(own.filter(r=>r.venueSide==='home'),stat,line),away:summarize(own.filter(r=>r.venueSide==='away'),stat,line)};
 if(role==='PITCHER'){splits.starter=summarize(own.filter(r=>r.pitchingRole==='STARTER'),stat,line);splits.reliever=summarize(own.filter(r=>r.pitchingRole==='RELIEVER'),stat,line);}
 const candidates=prior.filter(r=>r.opp===opponent&&r.playerKey!==playerKey);
 const groups=role==='PITCHER'?['STARTER','RELIEVER']:[null];
 const opponentSamples=groups.map(pitchingRole=>{
  const a=candidates.filter(r=>pitchingRole===null||r.pitchingRole===pitchingRole);
  const players=new Set(a.map(r=>r.playerKey)).size,uniqueGames=new Set(a.map(r=>r.gameId)).size;
  const enough=a.length>=15&&players>=5&&uniqueGames>=5;
  const sample=summarize(a,stat,line,15);
  return {pitchingRole,players,uniqueGames,...sample,status:enough?'OBSERVED_OPPONENT_SAMPLE':'INSUFFICIENT_SAMPLE',average:enough?sample.average:null,averageOpportunity:enough?sample.averageOpportunity:null};
 });
 return {splits,opponentSamples,unknownVenue:own.filter(r=>!['home','away'].includes(r.venueSide)).length,unknownPitchingRole:role==='PITCHER'?own.filter(r=>!['STARTER','RELIEVER'].includes(r.pitchingRole)).length:null,limitations:['Home/away splits are not park factors.','Opponent samples are unadjusted observed production, not comparable-player cohorts or causal effects.','Game-level starter labels do not establish future starting assignments.','Handedness, pitch types, confirmed lineup and weather are unavailable.']};
}
module.exports={context};

},
"./mlb-handedness.cjs":function(module,exports,require){
'use strict';
function starterHandSplits(rows,{playerKey,stat,line,asOf}){
 const starters=new Map();
 for(const r of rows){
  if(r?.role!=='PITCHER'||r.pitchingRole!=='STARTER'||r.date>=asOf)continue;
  const key=JSON.stringify([r.gameId,r.date,r.team,r.opp]);
  const list=starters.get(key)||[];list.push(r);starters.set(key,list);
 }
 const groups={L:[],R:[]};let unknown=0;
 for(const r of rows){
  if(r?.role!=='BATTER'||r.playerKey!==playerKey||r.date>=asOf)continue;
  const match=starters.get(JSON.stringify([r.gameId,r.date,r.opp,r.team]))||[];
  const hand=match.length===1?match[0].throwsHand:null;
  const value=stat==='hitsRunsRbi'?r.stats.hits+r.stats.runs+r.stats.rbi:r.stats[stat];
  if(!['L','R'].includes(hand)||!Number.isFinite(value)||value<0){unknown++;continue;}
  groups[hand].push(value);
 }
 const splits=Object.fromEntries(Object.entries(groups).map(([hand,a])=>[hand,{games:a.length,status:a.length>=5?'OBSERVED_STARTER_HAND_SPLIT':'INSUFFICIENT_SAMPLE',average:a.length>=5?a.reduce((n,v)=>n+v,0)/a.length:null,above:a.filter(v=>v>line).length,below:a.filter(v=>v<line).length,equal:a.filter(v=>v===line).length}]));
 return {splits,unknown,scope:'WHOLE_GAME_BY_OPPOSING_STARTER_HAND',limitations:['This is whole-game production classified by the opposing starting pitcher hand, not plate-appearance-level splits.','Relief pitcher handedness and actual batter-pitcher encounters are not established.']};
}
module.exports={starterHandSplits};

},
"./mlb-research.cjs":function(module,exports,require){
'use strict';
const {report}=require('./research-evidence-core');
const {advanced}=require('./mlb-advanced-evidence.cjs');
const {context}=require('./mlb-baseball-context.cjs');
const {starterHandSplits}=require('./mlb-handedness.cjs');
const {TEAMS}=require('./mlb-coverage-collector.cjs');
const fields={BATTER:['hits','totalBases','homeRuns','runs','rbi','walks','strikeouts','stolenBases','plateAppearances','atBats','hitsRunsRbi'],PITCHER:['outs','battersFaced','strikeouts','hitsAllowed','walksAllowed','earnedRuns']};
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const exposure=(r,role)=>r.stats[role==='BATTER'?'plateAppearances':'battersFaced'];
const value=(r,stat)=>stat==='hitsRunsRbi'?r.stats.hits+r.stats.runs+r.stats.rbi:r.stats[stat];
const summary=(rows,stat,line)=>({games:rows.length,average:rows.length?mean(rows.map(r=>value(r,stat))):null,above:rows.filter(r=>value(r,stat)>line).length,below:rows.filter(r=>value(r,stat)<line).length,equal:rows.filter(r=>value(r,stat)===line).length});
function valid(r){
 if(r?.sport!=='MLB'||!/^mlb:[1-9]\d*$/.test(r.playerKey)||r.playerKey!=='mlb:'+r.playerId||!Number.isSafeInteger(r.playerId)||typeof r.name!=='string'||!r.name.trim()||!fields[r.role]||!/^\d+$/.test(r.gameId)||!date(r.date)||!TEAMS.includes(Number(r.team))||!TEAMS.includes(Number(r.opp))||r.team===r.opp||!r.stats)return false;
 if(!fields[r.role].filter(f=>f!=='hitsRunsRbi').every(f=>count(r.stats[f]))||exposure(r,r.role)<=0)return false;
 const s=r.stats;
 return r.role==='BATTER'?s.hits<=s.atBats&&s.atBats<=s.plateAppearances&&s.homeRuns<=s.hits&&s.totalBases>=s.hits&&s.totalBases<=4*s.hits:s.strikeouts<=s.battersFaced;
}
function deepDive(own,stat,line,opponent){
 const all=summary(own,stat,line),recent=summary(own.slice(-10),stat,line),h2h=summary(own.filter(r=>r.opp===opponent),stat,line);
 if(own.length<5)return {status:'INSUFFICIENT_HISTORY',all,recent,h2h};
 const sorted=own.map(r=>value(r,stat)).sort((a,b)=>a-b);
 return {status:'OBSERVED_HISTORY',all,recent,h2h,range:{low:sorted[Math.floor((sorted.length-1)*.1)],high:sorted[Math.ceil((sorted.length-1)*.9)]}};
}
function scenarios(own,role,stat,line,customExposure){
 const recent=own.slice(-10);
 if(recent.length<5)return {status:'INSUFFICIENT_HISTORY'};
 if(new Set(recent.map(r=>r.team)).size!==1)return {status:'MIXED_TEAM_WINDOW'};
 const rate=recent.reduce((s,r)=>s+value(r,stat),0)/recent.reduce((s,r)=>s+exposure(r,role),0);
 const observed=recent.map(r=>exposure(r,role)).sort((a,b)=>a-b);
 const assumptions=[{label:'Observed lower opportunity',opportunities:observed[0]},{label:'Observed average opportunity',opportunities:mean(observed)},{label:'Observed upper opportunity',opportunities:observed.at(-1)}];
 if(customExposure!==null)assumptions.push({label:'Custom opportunity assumption',opportunities:customExposure});
 const references=assumptions.map(a=>({...a,estimate:a.opportunities*rate}));
 return {status:'HYPOTHETICAL_OPPORTUNITY',unit:role==='BATTER'?'plateAppearances':'battersFaced',rate,references,range:{low:Math.min(...references.map(x=>x.estimate)),high:Math.max(...references.map(x=>x.estimate))}};
}
function traitMatch(own,peers,role,stat,line,opponent){
 if(!opponent)return {status:'OPPONENT_UNAVAILABLE'};
 const recent=own.slice(-10);
 if(recent.length<5||new Set(recent.map(r=>r.team)).size!==1)return {status:'INSUFFICIENT_PLAYER_TRAITS'};
 const workload=mean(recent.map(r=>exposure(r,role))),rate=recent.reduce((s,r)=>s+value(r,stat),0)/recent.reduce((s,r)=>s+exposure(r,role),0);
 const matched=[];
 for(const history of peers.values())for(let i=5;i<history.length;i++){
  const g=history[i];if(g.opp!==opponent)continue;
  const prior=history.slice(Math.max(0,i-10),i).filter(r=>r.date<g.date);
  if(prior.length<5||prior.some(r=>r.team!==g.team))continue;
  const w=mean(prior.map(r=>exposure(r,role))),v=prior.reduce((s,r)=>s+value(r,stat),0)/prior.reduce((s,r)=>s+exposure(r,role),0);
  if(Math.abs(w-workload)>Math.max(1,workload*.25)||Math.abs(v-rate)>Math.max(.03,rate*.3))continue;
  matched.push({row:g,baseline:mean(prior.map(r=>value(r,stat)))});
 }
 const sample=summary(matched.map(x=>x.row),stat,line),players=new Set(matched.map(x=>x.row.playerKey)).size,games=new Set(matched.map(x=>x.row.gameId)).size;
 const enough=sample.games>=15&&players>=5&&games>=5;
 return {status:enough?'DESCRIPTIVE_PEER_MATCH':'INSUFFICIENT_PEER_SAMPLE',sample,players,uniqueGames:games,meanBaseline:enough?mean(matched.map(x=>x.baseline)):null,meanDelta:enough?mean(matched.map(x=>value(x.row,stat)-x.baseline)):null};
}
function run(rows,{playerKey,role,stat,line,asOf,opponent=null,customExposure=null,pitchingRole=null,feeds=[]}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null});
 if(!Array.isArray(feeds)||!Array.isArray(rows)||!/^mlb:[1-9]\d*$/.test(playerKey)||!fields[role]?.includes(stat)||!Number.isFinite(line)||line<0||!date(asOf)||(opponent!==null&&!TEAMS.includes(Number(opponent)))||(customExposure!==null&&(!count(customExposure)||customExposure>100)))return fail('INVALID_INPUT');
 if(pitchingRole!==null&&(role!=='PITCHER'||!['STARTER','RELIEVER'].includes(pitchingRole)))return fail('INVALID_PITCHING_ROLE');
 opponent=opponent===null?null:String(opponent);
 const relevant=rows.filter(r=>r?.role===role);
 if(!relevant.every(valid)||new Set(relevant.map(r=>r.playerKey+':'+r.gameId)).size!==relevant.length)return fail('HISTORY_CONFLICT');
 const groups=new Map();
 for(const r of relevant.filter(r=>r.date<asOf)){if(!groups.has(r.playerKey))groups.set(r.playerKey,[]);groups.get(r.playerKey).push(r);}
 for(const g of groups.values())g.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const own=groups.get(playerKey)||[];groups.delete(playerKey);
 if(!own.length)return fail('PLAYER_HISTORY_UNAVAILABLE');
 const scoped=pitchingRole===null?own:own.filter(r=>r.pitchingRole===pitchingRole);
 const scopedPeers=pitchingRole===null?groups:new Map([...groups].map(([k,a])=>[k,a.filter(r=>r.pitchingRole===pitchingRole)]));
 const d=deepDive(scoped,stat,line,opponent);
 const s=role==='PITCHER'&&pitchingRole===null?{status:'PITCHING_ROLE_REQUIRED'}:scenarios(scoped,role,stat,line,customExposure);
 const t=role==='PITCHER'&&pitchingRole===null?{status:'PITCHING_ROLE_REQUIRED'}:traitMatch(scoped,scopedPeers,role,stat,line,opponent);
 const baseball=context(relevant,{playerKey,role,stat,line,asOf,opponent});
 const pitching=rows.filter(r=>r?.role==='PITCHER');
 const handEvidence=role==='BATTER'&&pitching.every(valid)&&new Set(pitching.map(r=>r.playerKey+':'+r.gameId)).size===pitching.length?starterHandSplits([...relevant,...pitching],{playerKey,stat,line,asOf}):null;
 const references=[],ranges=[],missing=['FULL_HISTORY_COVERAGE','VERIFIED_GAME_CONTEXT','HANDEDNESS_MATCHUP','LINEUP_AND_STARTER','WEATHER_AND_BALLPARK'],flags=[];
 if(role==='PITCHER'&&pitchingRole===null)missing.push('PITCHING_ROLE_SELECTION');
 const add=(method,label,value,kind='HISTORICAL')=>references.push({method,label,value,kind});
 if(d.status==='OBSERVED_HISTORY'){add('Deep Dive','Observed historical average',d.all.average);add('Deep Dive','Last ten observed average',d.recent.average);if(d.h2h.games>=5)add('Deep Dive','Observed opponent average',d.h2h.average);else missing.push('HEAD_TO_HEAD_SAMPLE');ranges.push({source:'Observed historical percentiles',kind:'OBSERVED',...d.range});}else missing.push('DEEP_DIVE_SAMPLE');
 if(s.status==='HYPOTHETICAL_OPPORTUNITY'){for(const r of s.references)add('Scenarios',r.label,r.estimate,'CONDITIONAL');ranges.push({source:'Hypothetical opportunities',kind:'CONDITIONAL',...s.range});}else missing.push('SCENARIO_SAMPLE');
 if(t.status==='DESCRIPTIVE_PEER_MATCH')add('Trait Match','Observed comparable-player average',t.sample.average);else missing.push('TRAIT_SAMPLE_OR_CONTEXT');
 return {...report({sport:'MLB',playerKey,stat:role+':'+stat,line,references,ranges,missing,flags}),role,pitchingRole,asOf,opponent,deepDive:d,scenarios:s,traitMatch:t,baseball,handEvidence,advanced:advanced(relevant,feeds,{playerKey,role,stat,asOf,opponent,pitchingRole}),limitations:['Observed appearances are not necessarily contiguous.','Pitching scenarios and peer comparisons require an explicit historical role selection, not a confirmed future assignment.','Trait matching uses opportunity and production rate proxies, not verified pitch or batted-ball characteristics.','Hypothetical opportunity estimates are not calibrated forecasts.']};
}
module.exports={run,deepDive,scenarios,traitMatch,fields};

},
"./mlb-current-context.cjs":function(module,exports,require){
'use strict';
const {TEAMS}=require('./mlb-coverage-collector.cjs');
const id=x=>Number.isSafeInteger(x)&&x>0;
const stamp=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const unavailable=reason=>({status:'UNAVAILABLE',reason,adjustment:null});
function selectGame(raw,{team,gameId=null,now,fetchedAt}={}){
 const fetched=stamp(fetchedAt);
 if(!TEAMS.includes(team)||!Number.isFinite(now)||!Number.isFinite(fetched)||fetched>now||now-fetched>30*60000)return unavailable('INVALID_OR_STALE_SCHEDULE');
 if(!Array.isArray(raw?.dates)||raw.dates.some(d=>!Array.isArray(d.games)))return unavailable('INVALID_SCHEDULE');
 const candidates=[];
 for(const d of raw.dates)for(const g of d.games){
  const home=g.teams?.home?.team?.id,away=g.teams?.away?.team?.id,start=stamp(g.gameDate);
  if(home!==team&&away!==team)continue;
  if(gameId!==null&&g.gamePk!==gameId)continue;
  if(g.gameType!=='R'||!['Preview'].includes(g.status?.abstractGameState)||!['S','P'].includes(g.status?.codedGameState)||!Number.isFinite(start)||start<=now||start-now>7*86400000)continue;
  if(!id(g.gamePk)||!TEAMS.includes(home)||!TEAMS.includes(away)||home===away||!/^\d{4}-\d{2}-\d{2}$/.test(g.officialDate))return unavailable('GAME_IDENTITY_CONFLICT');
  const side=home===team?'home':'away',oppSide=side==='home'?'away':'home';
  candidates.push({gameId:g.gamePk,date:g.officialDate,start:g.gameDate,home,away,team,opponent:home===team?away:home,venueId:id(g.venue?.id)?g.venue.id:null,probablePitcherId:id(g.teams[side].probablePitcher?.id)?g.teams[side].probablePitcher.id:null,opposingProbablePitcherId:id(g.teams[oppSide].probablePitcher?.id)?g.teams[oppSide].probablePitcher.id:null});
 }
 if(new Set(candidates.map(g=>g.gameId)).size!==candidates.length)return unavailable('DUPLICATE_GAME');
 candidates.sort((a,b)=>stamp(a.start)-stamp(b.start)||a.gameId-b.gameId);
 if(!candidates.length)return unavailable('NO_ELIGIBLE_UPCOMING_GAME');
 const first=candidates[0];
 if(gameId===null&&candidates.filter(g=>g.date===first.date).length>1)return unavailable('GAME_SELECTION_REQUIRED');
 return {status:'SCHEDULED_GAME',...first,fetchedAt,adjustment:null};
}
function pregame(feed,game,{now,fetchedAt,playerId,role}={}){
 const fetched=stamp(fetchedAt),d=feed?.gameData;
 if(game?.status!=='SCHEDULED_GAME'||!id(playerId)||!['BATTER','PITCHER'].includes(role)||!Number.isFinite(now)||!Number.isFinite(fetched)||fetched>now||now-fetched>15*60000||!Number.isFinite(stamp(game.fetchedAt))||stamp(game.fetchedAt)>now||now-stamp(game.fetchedAt)>30*60000||stamp(game.start)<=now)return unavailable('INVALID_OR_STALE_CONTEXT');
 if(feed?.gamePk!==game.gameId||d?.teams?.home?.id!==game.home||d?.teams?.away?.id!==game.away||d?.datetime?.officialDate!==game.date||stamp(d?.datetime?.dateTime)!==stamp(game.start)||d?.status?.abstractGameState!=='Preview'||!['S','P'].includes(d.status?.codedGameState))return unavailable('PREGAME_IDENTITY_OR_STATUS_CONFLICT');
 const side=game.home===game.team?'home':'away',other=side==='home'?'away':'home';
 const box=feed.liveData?.boxscore?.teams;
 function lineup(s){
  const t=box?.[s],team=game[s],order=t?.battingOrder;
  if(t?.team?.id!==team||!Array.isArray(order)||order.length!==9||new Set(order).size!==9||!order.every(i=>id(i)&&t.players?.['ID'+i]?.person?.id===i))return null;
  return order;
 }
 const own=lineup(side),opp=lineup(other);
 if(own&&opp&&own.some(i=>opp.includes(i)))return unavailable('LINEUP_IDENTITY_CONFLICT');
 const probable=s=>id(d.probablePitchers?.[s]?.id)?d.probablePitchers[s].id:null;
 const a=probable(side),b=probable(other);
 const conflict=(a!==null&&game.probablePitcherId!==null&&a!==game.probablePitcherId)||(b!==null&&game.opposingProbablePitcherId!==null&&b!==game.opposingProbablePitcherId);
 const venue=id(d.venue?.id)&&d.venue.id===game.venueId?d.venue.id:null;
 const weather=venue!==null?{condition:typeof d.weather?.condition==='string'?d.weather.condition:null,temp:typeof d.weather?.temp==='string'||Number.isFinite(d.weather?.temp)?d.weather.temp:null,wind:typeof d.weather?.wind==='string'?d.weather.wind:null}:null;
 return {status:'PREGAME_SOURCE_CONTEXT',gameId:game.gameId,team:game.team,opponent:game.opponent,fetchedAt,venueId:venue,weather,weatherKind:'SOURCE_REPORTED_NOT_FORECAST',lineupStatus:own?'SOURCE_LISTED_NOT_CONFIRMED':'UNKNOWN',opponentLineupStatus:opp?'SOURCE_LISTED_NOT_CONFIRMED':'UNKNOWN',battingOrder:role==='BATTER'&&own?.includes(playerId)?own.indexOf(playerId)+1:null,selectedAvailability:'UNKNOWN',probablePitcherId:conflict?null:a,opposingProbablePitcherId:conflict?null:b,probablePitcherConflict:!!conflict,selectedProbableStarter:role==='PITCHER'&&!conflict&&a!==null?a===playerId:null,adjustment:null,limitations:['Source-listed batting order is not a confirmed lineup.','Probable pitchers may change.','Weather metadata is not a verified forecast.','Missing players do not establish injury or inactivity.']};
}
module.exports={selectGame,pregame};

},
"./mlb-live-context.cjs":function(module,exports,require){
'use strict';
const {selectGame,pregame}=require('./mlb-current-context.cjs');
const {run}=require('./mlb-research.cjs');
const {TEAMS}=require('./mlb-coverage-collector.cjs');
async function acquire({team,playerId,role,gameId=null,fetcher=fetch,clock=Date.now}={}){
 let requests=0;
 const fail=reason=>({status:'UNAVAILABLE',reason,requests,adjustment:null});
 if(!TEAMS.includes(team)||!Number.isSafeInteger(playerId)||playerId<=0||!['BATTER','PITCHER'].includes(role)||(gameId!==null&&(!Number.isSafeInteger(gameId)||gameId<=0)))return fail('INVALID_CONTEXT_INPUT');
 async function get(path,limit){
  if(++requests>2)throw Error('REQUEST_LIMIT');
  const response=await fetcher('https://statsapi.mlb.com/api/'+path,{redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!response.ok)throw Error('SOURCE_HTTP_ERROR');
  const reader=response.body.getReader(),parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('RESPONSE_LIMIT');parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}return JSON.parse(new TextDecoder().decode(bytes));
 }
 try{
  const start=clock(),day=t=>new Date(t).toISOString().slice(0,10);
  const raw=await get('v1/schedule?sportId=1&teamId='+team+'&startDate='+day(start-86400000)+'&endDate='+day(start+8*86400000)+'&gameType=R&hydrate=probablePitcher',4000000);
  const now=clock(),fetchedAt=new Date(start).toISOString();
  const game=selectGame(raw,{team,gameId,now,fetchedAt});
  if(game.status!=='SCHEDULED_GAME')return {...game,requests};
  const feedStart=clock(),feed=await get('v1.1/game/'+game.gameId+'/feed/live',12000000);
  const context=pregame(feed,game,{now:clock(),fetchedAt:new Date(feedStart).toISOString(),playerId,role});
  return { ...context,requests,game,playerId,role,source:'MLB_STATS_API'};
 }catch(e){return fail('SOURCE_UNAVAILABLE');}
}
async function research(rows,options,{fetcher=fetch,clock=Date.now,team,gameId=null}={}){
 const historical=run(rows,options);
 if(!historical.deepDive)return historical;
 const now=clock();
 if(options.asOf!==new Date(now).toISOString().slice(0,10))return {...historical,currentContext:{status:'UNAVAILABLE',reason:'HISTORICAL_RESEARCH_DATE',requests:0}};
 // Team is an explicit user selection, not inferred from historical membership.
 const currentContext=await acquire({team,gameId,playerId:Number(options.playerKey.slice(4)),role:options.role,fetcher,clock});
 if(currentContext.status==='PREGAME_SOURCE_CONTEXT'&&options.opponent!=null&&Number(options.opponent)!==currentContext.opponent)return {...historical,currentContext:{status:'UNAVAILABLE',reason:'RESEARCH_OPPONENT_CONFLICT',requests:currentContext.requests}};
 return {...historical,currentContext,contextAdjustmentsEnabled:false};
}
module.exports={acquire,research};

}
};const cache={};function load(p){if(!modules[p]&&modules[p+'.js'])p+='.js';if(!Object.hasOwn(modules,p))throw Error('Unknown module');if(!cache[p]){const m={exports:{}};cache[p]=m;modules[p](m,m.exports,load);}return cache[p].exports;}root.mlbResearchEngine={...load('./mlb-research.cjs'),...load('./mlb-live-context.cjs'),...load('./mlb-history-foundation.cjs'),...load('./mlb-advanced-evidence.cjs'),...load('./mlb-coverage-collector.cjs')};})(globalThis);
