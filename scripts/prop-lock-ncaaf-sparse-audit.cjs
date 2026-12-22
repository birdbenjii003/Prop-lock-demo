'use strict';
// Offline source-coverage diagnostic. Never infer zeroes, participation or game forecasts.
const {validateSeason,transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {evidence}=require('./prop-lock-ncaaf-result-evidence.cjs');
const families={
 kickReturns:['Kick Returns','Kick Return Yards','Longest Kick Return','Kick Return TDs'],
 puntReturns:['Punt Returns','Punt Return Yards','Longest Punt Return','Punt Return TDs'],
 fumbles:['Fumbles','Fumbles Lost','Fumbles Recovered'],
 interceptions:['Defensive Interceptions','Interception Yards','Interception TDs']
};
const positive=(r,keys)=>keys.some(k=>Number.isFinite(r.stats[k])&&r.stats[k]>0);
const comparator={
 kickReturns:['Carries','Receptions','Punt Returns'],
 puntReturns:['Carries','Receptions','Kick Returns'],
 fumbles:['Carries','Receptions','Passing Attempts','Kick Returns','Punt Returns'],
 interceptions:['Total Tackles','Solo Tackles','Passes Defended','Sacks','QB Hurries']
};
function sourceCoverage(rows){
 return Object.entries(families).flatMap(([family,stats])=>stats.map(stat=>{
  let observed=0,zeros=0,supported=0,categoryAbsent=0,fieldAbsent=0,otherActionWithoutStat=0;
  const histories=new Map(),games=new Set();
  for(const r of rows){
   if(!Object.hasOwn(r.stats,stat)){
    if(r.categories.includes(family))fieldAbsent++;else categoryAbsent++;
    if(positive(r,comparator[family]))otherActionWithoutStat++;
    continue;
   }
   observed++;zeros+=Number(r.stats[stat]===0);
   if(!evidence(r,stat))continue;
   supported++;games.add(r.gameId);
   const k=JSON.stringify([r.playerKey,r.team]),dates=histories.get(k)??new Set();dates.add(r.date);histories.set(k,dates);
  }
  return {family,stat,observed,explicitZeros:zeros,supported,categoryAbsent,fieldAbsent,otherActionWithoutStat,supportedGames:games.size,knownPlayerTeamSix:[...histories.values()].filter(d=>d.size>=6).length};
 }));
}
const day=d=>Date.parse(d)/86400000;
function conditionalDates(dates,cutoff){
 let previous=null,prior=0,cases=0;
 for(const d of [...new Set(dates)].sort()){
  if(previous!==null&&day(d)-day(previous)>45)prior=0;
  if(prior>=5&&d>=cutoff)cases++;
  prior++;previous=d;
 }
 return cases;
}
// Candidate schedules are based on previously observed return specialists, for
// development collection only. No claimed upper bound for unknown players.
// Hypothetical appearances count dates, not values, and never enter the brain.
function returnPlan(archive,schedule,limit=96){
 if(!Number.isInteger(limit)||limit<0||limit>96)throw Error('INVALID_PLAN_LIMIT');
 const existing=new Map(archive.games.map(g=>[g.id,g])),scheduled=new Map(),teams=new Map();
 for(const g of schedule){
  if(!g.id||scheduled.has(g.id)||!g.date||g.home===g.away||g.status!=='FINAL')throw Error('SPARSE_SCHEDULE_INVALID');
  scheduled.set(g.id,g);
  for(const t of [g.home,g.away]){const a=teams.get(t)??[];a.push(g);teams.set(t,a);}
 }
 for(const g of existing.values()){
  const s=scheduled.get(g.id);
  if(!s||s.date!==g.date||s.home!==g.home||s.away!==g.away)throw Error('SPARSE_SCHEDULE_CONFLICT');
 }
 const periods=[...new Set(archive.rows.map(r=>r.date))].sort(),cutoff=periods[Math.floor(periods.length*.5)];
 const specialists=new Map();
 for(const r of archive.rows)for(const family of ['kickReturns','puntReturns']){
  const stat=families[family][0];
  if(!positive(r,[stat])||!evidence(r,stat))continue;
  const k=JSON.stringify([family,r.playerKey,r.team]),x=specialists.get(k)??{family,team:r.team,dates:new Set()};
  x.dates.add(r.date);specialists.set(k,x);
 }
 const candidates=new Map(),known=[...specialists.values()].filter(x=>x.dates.size>=3);
 for(const x of known){
  x.missing=(teams.get(x.team)??[]).filter(g=>!existing.has(g.id)&&!x.dates.has(g.date));
  // Only plan games that could add an eligible observed-date history, under
  // the explicitly optimistic assumption that the returner appears.
  const before=conditionalDates(x.dates,cutoff);
  if(conditionalDates([...x.dates,...x.missing.map(g=>g.date)],cutoff)<=before)continue;
  for(const g of x.missing){
   const item=candidates.get(g.id)??{id:g.id,date:g.date,witnesses:0};
   item.witnesses++;candidates.set(g.id,item);
  }
 }
 const selected=[...candidates.values()].sort((a,b)=>b.witnesses-a.witnesses||a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).slice(0,limit);
 const ids=new Set(selected.map(g=>g.id));
 const potential=['kickReturns','puntReturns'].map(family=>{
  const group=known.filter(x=>x.family===family);
  let observedCases=0,hypotheticalCases=0,knownSpecialists=0;
  for(const x of group){
   const before=conditionalDates(x.dates,cutoff),after=conditionalDates([...x.dates,...x.missing.filter(g=>ids.has(g.id)).map(g=>g.date)],cutoff);
   observedCases+=before;hypotheticalCases+=after;knownSpecialists+=Number(after>before);
  }
  return {family,observedCases,hypotheticalCases,possibleAdditionalCases:hypotheticalCases-observedCases,knownSpecialists};
 });
 return {candidateGames:candidates.size,plannedGames:selected.length,cutoff,potential,collectionExecuted:false,developmentOnly:true,selected};
}
function audit(prior,current,priorSchedule,currentSchedule){
 validateSeason(prior,2024);validateSeason(current,2025);
 const benchmark=transfer(prior,current),needed=new Set(Object.values(families).flat());
 return {contract:'ncaaf-sparse-coverage-v1',priorGames:prior.games.length,currentGames:current.games.length,benchmarkMeasured:benchmark.measuredScopes,
  gaps:benchmark.results.filter(x=>needed.has(x.stat)).map(x=>({stat:x.stat,coverage:x.coverage,measured:!!x.metrics})),
  prior:sourceCoverage(prior.rows),current:sourceCoverage(current.rows),
  priorPlan:returnPlan(prior,priorSchedule),currentPlan:returnPlan(current,currentSchedule),
  requests:0,oddsRequests:0,missingValuesInferred:false,projection_enabled:false,calibrationVerified:false,independentHoldout:false,
  limitations:['Other recorded action is not proof of a zero in the absent category.','Known return specialists are selected retrospectively for development only; hypothetical cases are not actual observations or independent evidence.','Fumbles and interceptions require complete verified game participation and event reporting before unconditional calibration. No threshold changed.']};
}
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
 const {DATES,readPriorSchedules}=require('./prop-lock-ncaaf-season-expansion.cjs');
 const {readSchedules}=require('./prop-lock-ncaaf-calibration-coverage.cjs');
 const prior=loadNormalized({dir:'.ncaaf-history-2024',dates:DATES}),current=loadNormalized();
 if(prior.games.length!==249||current.games.length!==480)throw Error('EXPECTED_RETAINED_ARCHIVES_REQUIRED');
 const a=audit(prior,current,(await readPriorSchedules('.ncaaf-history-2024')).games,readSchedules('.ncaaf-source-cache'));
 console.log('NCAAF_SPARSE_COVERAGE',JSON.stringify(a));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={sourceCoverage,conditionalDates,returnPlan,audit};
