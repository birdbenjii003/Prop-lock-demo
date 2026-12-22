'use strict';
// Offline development experiments, not the native methods or a forecast.
const fs=require('node:fs');
const {normalize,nflRows}=require('./prop-lock-multisport-calibration.cjs');
const sports=['NFL','MLB','NHL','NCAAF'];
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const key=(...a)=>JSON.stringify(a);
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,livePredictionEnabled:false,independentHoldout:false};
function replay(rows,sport){
 const min=sport==='MLB'?10:5,periods=[...new Set(rows.map(r=>r.period))].sort((a,b)=>a-b);
 const split={calibration:periods[Math.floor(periods.length*.5)]??null,holdout:periods[Math.floor(periods.length*.75)]??null};
 const groups=new Map(),peers=new Map(),cases=[];
 for(const r of rows){const k=key(r.playerKey,r.role,r.stat);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);}
 const candidates=[];
 for(const g of groups.values()){
  g.sort((a,b)=>a.period-b.period||String(a.game).localeCompare(String(b.game)));
  let history=[],last=null;
  for(let i=0;i<g.length;){
   let j=i+1;while(j<g.length&&g[j].period===g[i].period)j++;
   const targets=g.slice(i,j),r=targets[0];i=j;
   if(new Set(targets.map(x=>x.team)).size!==1){history=[];last=null;continue;}
   if(last&&(last.team!==r.team||(sport==='NFL'?(last.season!==r.season||r.period-last.period>4):r.period-last.period>45)))history=[];
   if(history.length>=min){
    const h=history.slice(-min),baseline=mean(h.map(x=>x.value)),recent=mean(h.slice(-3).map(x=>x.value));
    const deep=.7*baseline+.3*recent;
    const valid=h.every(x=>x.volume>0&&x.unit&&x.unit===h[0].unit);
    const volume=valid?mean(h.slice(-3).map(x=>x.volume)):null;
    const rate=valid?h.reduce((s,x)=>s+x.value,0)/h.reduce((s,x)=>s+x.volume,0):null;
    const scenario=valid?.5*deep+.5*volume*rate:deep;
    for(const target of targets)candidates.push({...target,baseline,deep,scenario,scenarioEligible:valid,expectedVolume:volume,rate,expectedUnit:valid?h[0].unit:null,priorThrough:h.at(-1).period});
   }
   history.push(...targets);history=history.slice(-min);last=r;
  }
 }
 candidates.sort((a,b)=>a.period-b.period);
 for(let i=0;i<candidates.length;){
  let j=i+1;while(j<candidates.length&&candidates[j].period===candidates[i].period)j++;
  const batch=candidates.slice(i,j);i=j;
  for(const r of batch){
   const pk=key(r.opponent,r.role,r.stat,r.expectedUnit);
   // Compare only peers' *pre-event* expected workload and production; target actuals never enter scoring.
   const eligible=r.scenarioEligible&&r.opponent&&r.rate>0?(peers.get(pk)??[]).filter(p=>p.playerKey!==r.playerKey&&p.team!==r.team&&p.expectedVolume/r.expectedVolume>=.75&&p.expectedVolume/r.expectedVolume<=1.25&&p.rate/r.rate>=.75&&p.rate/r.rate<=1.25&&(sport==='NFL'?p.season===r.season:r.period-p.period<=90)): [];
   const traitEligible=eligible.length>=15&&new Set(eligible.map(p=>p.playerKey)).size>=5&&new Set(eligible.map(p=>p.game)).size>=5;
   const adjustment=traitEligible?.25*clamp(mean(eligible.map(p=>(p.value-p.scenario)/Math.max(1,Math.abs(p.scenario)))),-.35,.35):0;
   if(split.calibration<split.holdout&&r.period>=split.calibration)cases.push({...r,phase:r.period<split.holdout?'CALIBRATION':'HOLDOUT',trait:r.scenario+Math.abs(r.scenario)*adjustment,traitEligible,peerCases:eligible.length});
  }
  // Publish an entire date/week only after it has been scored (including doubleheaders).
  for(const r of batch)if(r.opponent&&r.scenarioEligible&&r.rate>0){const pk=key(r.opponent,r.role,r.stat,r.expectedUnit);if(!peers.has(pk))peers.set(pk,[]);peers.get(pk).push(r);}
 }
 return {split,cases};
}
const enough=a=>a.length>=100&&new Set(a.map(r=>r.game)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
function compare(a,from,to,filter){
 const paired=a.filter(filter),counts={cases:a.length,pairedCases:paired.length,pairedGames:new Set(paired.map(r=>r.game)).size,pairedPlayers:new Set(paired.map(r=>r.playerKey)).size};
 const metric=g=>({referenceMAE:mean(g.map(r=>Math.abs(r.value-r[from]))),candidateMAE:mean(g.map(r=>Math.abs(r.value-r[to])))});
 return {...counts,paired:enough(paired)?metric(paired):null,all:enough(a)?metric(a):null};
}
function evaluate(cases,scopes){
 const improve=m=>m&&m.candidateMAE<m.referenceMAE;
 return scopes.map(({role,stat})=>{
  const a=cases.filter(r=>r.role===role&&r.stat===stat),cal=a.filter(r=>r.phase==='CALIBRATION'),later=a.filter(r=>r.phase==='HOLDOUT');
  const stages=[['deep','baseline','deep',()=>true],['scenario','deep','scenario',r=>r.scenarioEligible],['trait','scenario','trait',r=>r.traitEligible]].map(([name,from,to,filter])=>{
   const calibration=compare(cal,from,to,filter),holdout=compare(later,from,to,filter);
   const supported=improve(calibration.paired)&&improve(calibration.all)&&improve(holdout.paired)&&improve(holdout.all);
   return {name,calibration,holdout,status:!calibration.paired||!holdout.paired?'INSUFFICIENT_PAIRED_EVIDENCE':supported?'DEVELOPMENT_CONTRIBUTION_OBSERVED':'DEVELOPMENT_CONTRIBUTION_NOT_DEMONSTRATED'};
  });
  return {role,stat,stages};
 });
}
function audit(sport,data){
 const n=normalize(sport,data),opponents=new Map();
 for(const r of data.rows){
  const period=sport==='NFL'?r.season*100+r.week:Date.parse(r.date)/86400000;
  const k=key(r.playerKey,r.team,period,sport==='NFL'?period+':'+[r.team,r.opp].sort().join(':'):r.gameId),opp=r.opp??r.opponent;
  if(opponents.has(k)&&opponents.get(k)!==opp)opponents.set(k,null);else if(!opponents.has(k))opponents.set(k,opp);
 }
 const rows=n.rows.map(r=>({...r,opponent:opponents.get(key(r.playerKey,r.team,r.period,r.game))??null}));
 const result=replay(rows,sport),scopes=[...new Map(rows.map(r=>[key(r.role,r.stat),{role:r.role,stat:r.stat}])).values()];
 return {contract:'prop-lock-multisport-method-development-v1',sport,observations:rows.length,issues:n.issues,split:result.split,results:evaluate(result.cases,scopes),...flags,limitations:['Fixed chronological development proxies only; not native three-step evaluation or independent verification.','Role/team continuity; same-date/week excluded from prior evidence. Opponent is known historical schedule context, not verified pregame information.','Workload uses prior observations only; no injuries/weather or prospective market lines.','Comparable opponent adjustments require 15 earlier cases, 5 peers and 5 games with comparable expected workload and rate.','No production weights changed.']};
}
async function main(){
 const sport=process.argv[2];if(!sports.includes(sport))throw Error('INVALID_SPORT');
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const loaded=sport==='NFL'?{source:'REPOSITORY_NFLVERSE_ARCHIVE',data:{rows:nflRows(fs.readFileSync('data/nfl_history_2023_2025.csv','utf8'),fs.readFileSync('index.html','utf8'))}}:await require('./multisport-retained-audit.cjs').load(sport);
 if(loaded.reason){console.log('MULTISPORT_METHOD_DEVELOPMENT',JSON.stringify({sport,status:'SOURCE_UNAVAILABLE',reason:loaded.reason,...flags}));return;}
 for(const scope of Array.isArray(loaded)?loaded:[loaded])console.log('MULTISPORT_METHOD_DEVELOPMENT',JSON.stringify({source:scope.source,...audit(sport,scope.data)}));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={replay,evaluate,audit};
