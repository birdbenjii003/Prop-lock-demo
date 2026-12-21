'use strict';
// Offline chronological baselines only; never a live projection or market evaluation.
const fs=require('node:fs'),vm=require('node:vm');
const {NBA_STATS}=require('./nba-history-foundation');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const {volumeFor,createDeepDive}=require('./ncaaf-deep-dive.cjs');
const MLB=require('./mlb-research.cjs').fields,NHL=require('./nhl-history-foundation.cjs').fields;
const MLB_TEAMS=require('./mlb-coverage-collector.cjs').TEAMS;
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false};
const sports=['NFL','MLB','NHL','NCAAB','NCAAF'];
const day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const count=x=>Number.isSafeInteger(x)&&x>=0;
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
const nflFields={'Passing Attempts':['attempts','attempts'],'Passing Yards':['passing_yards','attempts'],'Passing TDs':['passing_tds','attempts'],Interceptions:['passing_interceptions','attempts'],Carries:['carries','carries'],'Rushing Yards':['rushing_yards','carries'],'Rushing TDs':['rushing_tds','carries'],Targets:['targets','targets'],Receptions:['receptions','targets'],'Receiving Yards':['receiving_yards','targets'],'Receiving TDs':['receiving_tds','targets']};
const nflTeams=new Set('ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LA LAR LAC LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WAS WSH'.split(' '));
const canonical=t=>({LA:'LAR',WAS:'WSH'})[t]??t;
const signed=s=>['Passing Yards','Rushing Yards','Receiving Yards','Longest Rush','Longest Reception','Interception Yards','Kick Return Yards','Longest Kick Return','Punt Return Yards','Longest Punt Return','Punt Yards','Longest Punt','Rushing + Receiving Yards'].includes(s);
function nflRows(csv,html){
 // Reuse repository CSV parser, NOT importer profile eligibility (which inspects future weeks).
 const start=html.indexOf('function parseCsv(raw)'),end=html.indexOf('const statColumns=',start);
 if(start<0||end<0)throw Error('NFL_PARSER_NOT_FOUND');
 const ctx=vm.createContext({});vm.runInContext(html.slice(start,end),ctx,{timeout:2000});
 const parsed=ctx.parseCsv(csv.replace(/^\uFEFF/,'')),header=Array.from(parsed[0]??[]),ix=Object.fromEntries(header.map((x,i)=>[x,i]));
 if(new Set(header).size!==header.length||['player_id','recent_team','opponent_team','season','week','season_type',...Object.values(nflFields).flat()].some(x=>!Object.hasOwn(ix,x)))throw Error('NFL_ARCHIVE_FIELDS_MISSING');
 const numeric=x=>typeof x==='string'&&/^-?\d+$/.test(x)?Number(x):null;
 const rows=[];
 for(const a of parsed.slice(1)){
  if(a.length!==header.length||a[ix.season_type]!=='REG')continue;
  const playerKey='id:'+a[ix.player_id],team=canonical(a[ix.recent_team]),opp=canonical(a[ix.opponent_team]),season=numeric(a[ix.season]),week=numeric(a[ix.week]);
  if(!/^id:00-\d{7}$/.test(playerKey)||!nflTeams.has(team)||!nflTeams.has(opp)||team===opp||season===null||season<1990||season>2100||week===null||week<1||week>18)continue;
  rows.push({playerKey,team,opp,season,week,stats:Object.fromEntries(Object.entries(nflFields).map(([stat,[field,volume]])=>[stat,{value:numeric(a[ix[field]]),volume:numeric(a[ix[volume]])}]))});
 }
 return rows;
}
function normalize(sport,data){
 if(!sports.includes(sport)||!Array.isArray(data?.rows)||data.rows.length>300000)throw Error('INVALID_SOURCE');
 const out=[],issues={invalid:0,missingStats:0,noOpportunity:0,unknownRole:0,duplicate:0},seen=new Map(),dups=new Set();
 const add=(r,role,stat,value,volume,unit)=>{
  if(value===null||value===undefined){issues.missingStats++;return;}
  if(!Number.isFinite(value)||Math.abs(value)>5000||(!signed(stat)&&value<0)){issues.invalid++;return;}
  if(volume!==null&&(!Number.isFinite(volume)||volume<0)){issues.invalid++;return;}
  const t=sport==='NFL'?r.season*100+r.week:Date.parse(r.date)/86400000,game=sport==='NFL'?t+':'+[r.team,r.opp].sort().join(':'):r.gameId;
  const row={sport,role,stat,playerKey:r.playerKey,team:r.team,period:t,season:sport==='NFL'?r.season:null,game,value,volume,unit};
  const key=JSON.stringify([row.playerKey,role,stat,t,game]);
  if(seen.has(key)){dups.add(key);issues.duplicate++;}else seen.set(key,row);
 };
 if(sport==='NCAAB'&&require('./ncaab-history-foundation.cjs').profiles(data.rows).status!=='NORMALIZED_HISTORY'&&data.rows.length)throw Error('NCAAB_HISTORY_CONFLICT');
 if(sport==='NCAAF'&&createDeepDive(data.rows).run({}).reason!=='INVALID_INPUT')throw Error('NCAAF_HISTORY_CONFLICT');
 const identity=r=>sport==='NFL'?JSON.stringify([r?.playerKey,r?.season,r?.week]):JSON.stringify([r?.playerKey,r?.gameId,sport==='MLB'?r?.role:null]);
 const occurrences=new Map();for(const r of data.rows){const k=identity(r);occurrences.set(k,(occurrences.get(k)??0)+1);}
 for(const r of data.rows){
  if(occurrences.get(identity(r))>1){issues.duplicate++;continue;}
  if(sport==='NFL'){
   if(!/^id:00-\d{7}$/.test(r.playerKey??'')||!nflTeams.has(r.team)||!nflTeams.has(r.opp)||r.team===r.opp||!Number.isInteger(r.season)||!Number.isInteger(r.week)||r.week<1||r.week>18){issues.invalid++;continue;}
   for(const [stat,[field,volume]] of Object.entries(nflFields)){
    const x=r.stats?.[stat];if(!x||!count(x.volume)||x.volume===0){issues.noOpportunity++;continue;}
    if(!Number.isSafeInteger(x.value)){issues.missingStats++;continue;}
    add(r,volume,stat,x.value,field===volume?null:x.volume,field===volume?null:volume);
   }continue;
  }
  if(!r||r.sport!==sport||!day(r.date)||!id(r.gameId)||!id(r.team)||!id(r.opp??r.opponent)||r.team===(r.opp??r.opponent)){issues.invalid++;continue;}
  if(sport==='MLB'||sport==='NHL'){
   const fields=sport==='MLB'?MLB:NHL,base=r.role,stats=r.stats;
   if(!Number.isSafeInteger(r.playerId)||r.playerKey!==sport.toLowerCase()+':'+r.playerId||!fields[base]||!stats||!fields[base].filter(k=>k!=='hitsRunsRbi').every(k=>count(stats[k]))){issues.invalid++;continue;}
   let role=base,volume,unit;
   if(sport==='MLB'){
    if(!MLB_TEAMS.includes(Number(r.team))||!MLB_TEAMS.includes(Number(r.opp))||(base==='BATTER'?(stats.hits>stats.atBats||stats.atBats>stats.plateAppearances||stats.homeRuns>stats.hits||stats.totalBases<stats.hits||stats.totalBases>4*stats.hits):stats.strikeouts>stats.battersFaced)){issues.invalid++;continue;}
    unit=base==='BATTER'?'plateAppearances':'battersFaced';volume=stats[unit];
    if(base==='PITCHER'){if(!['STARTER','RELIEVER'].includes(r.pitchingRole)){issues.unknownRole++;continue;}role+=':'+r.pitchingRole;}
   }else{
    if(!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||(base==='SKATER'?(stats.points!==stats.goals+stats.assists||stats.goals>stats.shots||stats.powerPlayGoals>stats.goals):stats.saves+stats.goalsAgainst!==stats.shotsAgainst)){issues.invalid++;continue;}
    unit='iceTimeSeconds';volume=r.seconds;
    if(base==='GOALIE'){if(!['STARTER','RELIEVER'].includes(r.goalieRole)){issues.unknownRole++;continue;}role+=':'+r.goalieRole;}
   }
   if(volume<=0){issues.noOpportunity++;continue;}
   for(const stat of fields[base])add(r,role,stat,stat==='hitsRunsRbi'?stats.hits+stats.runs+stats.rbi:stats[stat],stat===unit?null:volume,stat===unit?null:unit);
  }else if(sport==='NCAAB'){
   for(const [stat,read] of Object.entries(NBA_STATS))add(r,'PLAYED',stat,read(r),r.minutes,'minutes');
  }else{
   for(const stat of STATS){
    if(!Object.hasOwn(r.stats,stat)){issues.missingStats++;continue;}
    const keys=volumeFor(stat),use=keys.length===1&&['Passing Attempts','Carries','Field Goal Attempts','Extra Point Attempts','Punts','Kick Returns','Punt Returns'].includes(keys[0])&&keys[0]!==stat&&!stat.startsWith('Longest')&&!['Punts Inside 20','Punt Touchbacks'].includes(stat);
    const v=use&&count(r.stats[keys[0]])&&r.stats[keys[0]]>0?r.stats[keys[0]]:null;
    add(r,'OBSERVED_STAT',stat,r.stats[stat],v,v===null?null:keys[0]);
   }
  }
 }
 for(const [k,r] of seen)if(!dups.has(k))out.push(r);
 return {rows:out,issues};
}
function buildCases(sport,data){
 const n=normalize(sport,data),periods=[...new Set(n.rows.map(r=>r.period))].sort((a,b)=>a-b);
 const split={calibration:periods[Math.floor(periods.length*.5)]??null,holdout:periods[Math.floor(periods.length*.75)]??null,periodCount:periods.length,unit:sport==='NFL'?'season*100+week':'UTC calendar day index'};
 const groups=new Map(),cases=[],min=sport==='MLB'?10:5;
 for(const r of n.rows){const k=[r.playerKey,r.stat,r.role].join('|');if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 for(const g of groups.values()){
  g.sort((a,b)=>a.period-b.period||a.game.localeCompare(b.game));
  let prior=[],last=null;
  for(let i=0;i<g.length;){
   let j=i+1;while(j<g.length&&g[j].period===g[i].period)j++;
   const dayRows=g.slice(i,j),r=dayRows[0];i=j;
   if(new Set(dayRows.map(x=>x.team)).size!==1){prior=[];last=null;continue;}
   if(last&&(r.team!==last.team||sport==='NFL'&&(r.season!==last.season||r.period-last.period>4)||sport!=='NFL'&&r.period-last.period>45))prior=[];
   if(prior.length>=min&&r.period>=split.calibration&&split.calibration<split.holdout){
    const history=prior.slice(-min),baseline=mean(history.map(x=>x.value)),line=Math.floor(baseline)+.25;
    const volumeReady=history.every(x=>x.volume!==null&&x.volume>0&&x.unit===history[0].unit);
    const usage=volumeReady?history.reduce((a,x)=>a+x.value,0)/history.reduce((a,x)=>a+x.volume,0)*mean(history.slice(-Math.min(3,min)).map(x=>x.volume)):null;
    for(const target of dayRows)cases.push({stat:r.stat,role:r.role,playerKey:r.playerKey,game:target.game,period:r.period,priorThrough:history.at(-1).period,phase:r.period<split.holdout?'CALIBRATION':'HOLDOUT',baseline,usage,actual:target.value,line,outcome:Number(target.value>line),rawProbability:(history.filter(x=>x.value>line).length+1)/(min+2)});
   }
   prior.push(...dayRows);if(prior.length>min)prior=prior.slice(-min);last=r;
  }
 }
 return {cases,split,issues:n.issues,observations:n.rows.length,minimumPrior:min,scopes:[...new Map(n.rows.map(r=>[r.role+'|'+r.stat,{role:r.role,stat:r.stat}])).values()]};
}
const bin=p=>Math.min(4,Math.floor(p*5));
const enough=a=>a.length>=100&&new Set(a.map(r=>r.game)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
function evaluate(cases){
 const groups=new Map();for(const r of cases){const k=r.role+'|'+r.stat;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 return [...groups.values()].map(a=>{
  const cal=a.filter(r=>r.phase==='CALIBRATION'),test=a.filter(r=>r.phase==='HOLDOUT'),r=a[0],eligible=enough(cal)&&enough(test);
  const base={stat:r.stat,role:r.role,calibrationCases:cal.length,holdoutCases:test.length,holdoutGames:new Set(test.map(r=>r.game)).size,holdoutPlayers:new Set(test.map(r=>r.playerKey)).size,status:eligible?'DESCRIPTIVE_BENCHMARK_MEASURED':'INSUFFICIENT_CALIBRATION_COVERAGE'};
  if(!eligible)return {...base,metrics:null};
  const err=cal.map(x=>Math.abs(x.actual-x.baseline)).sort((a,b)=>a-b),width=err[Math.ceil((err.length+1)*.8)-1];
  const probs=Array.from({length:5},(_,i)=>{const g=cal.filter(x=>bin(x.rawProbability)===i);return enough(g)?(g.reduce((a,x)=>a+x.outcome,0)+1)/(g.length+2):null;});
  const matched=test.filter(x=>probs[bin(x.rawProbability)]!==null),usage=test.filter(x=>x.usage!==null);
  const mae=(a,k)=>a.length?mean(a.map(x=>Math.abs(x.actual-x[k]))):null,brier=(a,fn)=>a.length?mean(a.map(x=>(fn(x)-x.outcome)**2)):null;
  return {...base,metrics:{baselineMAE:mae(test,'baseline'),usagePairedCases:usage.length,pairedBaselineMAE:mae(usage,'baseline'),pairedUsageMAE:mae(usage,'usage'),intervalCoverage:mean(test.map(x=>Number(x.actual>=x.baseline-width&&x.actual<=x.baseline+width))),intervalTarget:.8,intervalWidth:2*width,rawBrier:brier(test,x=>x.rawProbability),calibratedPairedCases:matched.length,pairedRawBrier:brier(matched,x=>x.rawProbability),pairedCalibratedBrier:brier(matched,x=>probs[bin(x.rawProbability)]),reliability:probs.map((p,i)=>{const g=matched.filter(x=>bin(x.rawProbability)===i);return {bin:i,probability:p,cases:g.length,observed:g.length?mean(g.map(x=>x.outcome)):null};})}};
 });
}
function audit(sport,data){
 const x=buildCases(sport,data),results=evaluate(x.cases),measured=new Set(results.map(r=>r.role+'|'+r.stat));
 for(const scope of x.scopes)if(!measured.has(scope.role+'|'+scope.stat))results.push({...scope,status:'NO_ELIGIBLE_CASES',calibrationCases:0,holdoutCases:0,holdoutGames:0,holdoutPlayers:0,metrics:null});
 return {contract:'prop-lock-multisport-calibration-v1',sport,status:results.some(x=>x.metrics)?'RETROSPECTIVE_BENCHMARK_MEASURED':'INSUFFICIENT_CALIBRATION_COVERAGE',split:x.split,observations:x.observations,minimumPrior:x.minimumPrior,issues:x.issues,results,...flags,independentHoldout:false,limitations:['Retrospective observed stat appearances; chronological split of retained scope, not an untouched prospective test.','NFL requires positive recorded unit participation; no claim that a zero opportunity row means absence.','Same-date games use only earlier dates; no verified pregame roles, exact kickoff, injuries or DNPs.','Quarter-unit synthetic thresholds are not sportsbook lines; no settlement or betting accuracy inferred.','Baseline and historical workload proxy only, not the combined three-step method.']};
}
async function main(){
 const sport=process.argv[2];if(!sports.includes(sport))throw Error('INVALID_SPORT');
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 let loaded;
 if(sport==='NFL'){
  const p='data/nfl_history_2023_2025.csv';if(!fs.existsSync(p)){console.log('MULTISPORT_CALIBRATION',JSON.stringify({sport,status:'SOURCE_UNAVAILABLE',...flags}));return;}
  loaded={source:'REPOSITORY_NFLVERSE_ARCHIVE',data:{rows:nflRows(fs.readFileSync(p,'utf8'),fs.readFileSync('index.html','utf8'))}};
 }else loaded=await require('./multisport-retained-audit.cjs').load(sport);
 if(loaded.reason){console.log('MULTISPORT_CALIBRATION',JSON.stringify({sport,status:'SOURCE_UNAVAILABLE',reason:loaded.reason,...flags}));return;}
 for(const scope of Array.isArray(loaded)?loaded:[loaded])console.log('MULTISPORT_CALIBRATION',JSON.stringify({source:scope.source,...audit(sport,scope.data)}));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={nflRows,normalize,buildCases,evaluate,audit};
