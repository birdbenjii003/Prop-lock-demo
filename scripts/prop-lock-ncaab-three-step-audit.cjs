'use strict';
// Development-only feature replay. This is not a live prediction or a complete replay of native three-step reports.
const {NBA_STATS}=require('./nba-history-foundation');
const {profiles}=require('./ncaab-history-foundation.cjs');
const {loadCache}=require('./ncaab-current-cache-research.cjs');
const statNames=Object.keys(NBA_STATS),variants=['baseline','deep','deepScenario','threeStep'];
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const day=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const dif=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false,independentHoldout:false};
const enough=a=>a.length>=100&&new Set(a.map(r=>r.gameId)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
const dims={Points:['Points','Three Pointers Made','Assists'],Rebounds:['Rebounds','Blocks','Points'],Assists:['Assists','Turnovers','Points'],'Three Pointers Made':['Three Pointers Made','Points','Assists'],Steals:['Steals','Blocks','Turnovers'],Blocks:['Blocks','Rebounds','Steals'],Turnovers:['Turnovers','Assists','Points'],'Points + Rebounds + Assists':['Points','Rebounds','Assists'],'Points + Rebounds':['Points','Rebounds','Blocks'],'Points + Assists':['Points','Assists','Turnovers'],'Rebounds + Assists':['Rebounds','Assists','Points']};
const floors={Points:5,Rebounds:2.5,Assists:2,'Three Pointers Made':1,Steals:.75,Blocks:.75,Turnovers:1};
function buildReplay(rows,{calibrationStart,holdoutStart,endExclusive}){
 if(!Array.isArray(rows)||rows.length>150000||![calibrationStart,holdoutStart,endExclusive].every(day)||!(calibrationStart<holdoutStart&&holdoutStart<endExclusive))throw Error('INVALID_REPLAY_INPUT');
 const source=rows.filter(r=>!day(r?.date)||r.date<endExclusive);
 if(profiles(source).status!=='NORMALIZED_HISTORY')throw Error('INVALID_RETAINED_HISTORY');
 const byPlayer=new Map(),cohorts=new Map(),featureRows=[];
 for(const r of source){const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}
 for(const a of byPlayer.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
  let prior=[],prev=null;
  const counts=new Map();for(const r of a)counts.set(r.date,(counts.get(r.date)??0)+1);
  for(const r of a){
   if(counts.get(r.date)!==1){prior=[];prev=null;continue;}
   if(prev&&(prev.team!==r.team||dif(r.date,prev.date)>45))prior=[];
   if(prior.length>=5){
    const last5=prior.slice(-5),window=prior.slice(-10),totalMinutes=window.reduce((n,x)=>n+x.minutes,0),avgMinutes=totalMinutes/window.length,recentMinutes=mean(last5.slice(-3).map(x=>x.minutes));
    const rate=Object.fromEntries(Object.entries(NBA_STATS).map(([stat,read])=>[stat,40*window.reduce((n,x)=>n+read(x),0)/totalMinutes]));
    for(const [stat,read] of Object.entries(NBA_STATS)){
     const baseline=mean(last5.map(read)),deep=.7*baseline+.3*mean(prior.map(read));
     const scenario=rate[stat]/40*recentMinutes,deepScenario=.75*deep+.25*scenario;
     const entry={stat,playerKey:r.playerKey,gameId:r.gameId,date:r.date,opponent:r.opponent,priorThrough:prior.at(-1).date,actual:read(r),baseline,deep,deepScenario,avgMinutes,rate};
     featureRows.push(entry);const key=stat+'|'+r.opponent;const c=cohorts.get(key)??[];c.push(entry);cohorts.set(key,c);
    }
   }
   prior.push(r);prev=r;
  }
 }
 const cases=[];
 for(const group of cohorts.values()){
  group.sort((a,b)=>a.date.localeCompare(b.date)||a.playerKey.localeCompare(b.playerKey)||a.gameId.localeCompare(b.gameId));
  let start=0,dayStart=0;
  for(let i=0;i<group.length;i++){
   const r=group[i];while(start<i&&dif(r.date,group[start].date)>120)start++;
   if(i===0||r.date!==group[i-1].date)dayStart=i;
   if(r.date<calibrationStart)continue;
   const priorOpponents=group.slice(start,dayStart).filter(p=>p.playerKey!==r.playerKey),workload=priorOpponents.filter(p=>Math.abs(p.avgMinutes-r.avgMinutes)<=5),matches=workload.filter(p=>dims[r.stat].every(d=>Math.abs(p.rate[d]-r.rate[d])<=Math.max(floors[d],r.rate[d]*.3)));
   const players=new Set(matches.map(p=>p.playerKey)).size,games=new Set(matches.map(p=>p.gameId)).size,eligible=matches.length>=15&&players>=5&&games>=5;
   const delta=eligible?mean(matches.map(p=>p.actual-p.baseline)):null;
   cases.push({...r,phase:r.date<holdoutStart?'CALIBRATION':'DEVELOPMENT_HOLDOUT',threeStep:Math.max(0,r.deepScenario+(eligible?.5*matches.length/(matches.length+30)*delta:0)),trait:{eligible,priorOpponentCases:priorOpponents.length,workloadCases:workload.length,cases:matches.length,players,games,latestDate:matches.at(-1)?.date??null}});
  }
 }
 return cases;
}
function scores(rows){return rows.length?Object.fromEntries(variants.map(k=>[k,mean(rows.map(r=>Math.abs(r.actual-r[k])))])):null;}
function summarize(cases){
 return statNames.map(stat=>{
  const cal=cases.filter(r=>r.stat===stat&&r.phase==='CALIBRATION'),later=cases.filter(r=>r.stat===stat&&r.phase==='DEVELOPMENT_HOLDOUT'),matched=later.filter(r=>r.trait.eligible);
  const m=scores(cal),eligible=enough(cal)&&enough(later),selected=eligible?variants.reduce((best,k)=>m[k]<m[best]?k:best,variants[0]):null;
  return {stat,status:eligible?'DEVELOPMENT_REPLAY_MEASURED':'INSUFFICIENT_REPLAY_COVERAGE',calibrationCases:cal.length,holdoutCases:later.length,holdoutGames:new Set(later.map(r=>r.gameId)).size,holdoutPlayers:new Set(later.map(r=>r.playerKey)).size,calibrationMAE:eligible?m:null,holdoutMAE:eligible?scores(later):null,selectedOnCalibration:selected,traitCoveredCases:matched.length,traitFunnel:{priorOpponentAtLeast15:later.filter(r=>r.trait.priorOpponentCases>=15).length,workloadAtLeast15:later.filter(r=>r.trait.workloadCases>=15).length,matchedAtLeast15:later.filter(r=>r.trait.cases>=15).length,fullEligibility:matched.length},traitComparison:enough(matched)?scores(matched):null};
 });
}
function audit(rows){
 const dates=[...new Set(rows.map(r=>r.date))].sort();if(dates.length<8||!dates.every(day))throw Error('INSUFFICIENT_DATE_COVERAGE');
 const split={calibrationStart:dates[Math.floor(dates.length*.5)],holdoutStart:dates[Math.floor(dates.length*.75)],endExclusive:new Date(Date.parse(dates.at(-1))+86400000).toISOString().slice(0,10)};
 return {contract:'prop-lock-ncaab-three-step-development-v1',split,results:summarize(buildReplay(rows,split)),...flags,limitations:['Retrospective feature proxy, not actual live research report or unseen holdout.','Prior same-team appearances only; no current injury, rotation or exact market line.','Fixed experimental Deep Dive blends, prior minutes scenario and earlier matched opponent residuals; no predictive authorization.','Comparison metrics withheld when minimum case, player and game counts fail.']};
}
if(require.main===module){try{const cache=loadCache({season:2027});if(cache.withheld.length||cache.games.length!==cache.files)throw Error('CACHE_REPLAY_CONFLICT');console.log('NCAAB_THREE_STEP_DEVELOPMENT_AUDIT',JSON.stringify({games:cache.games.length,...audit(cache.rows)}));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={buildReplay,summarize,audit};
