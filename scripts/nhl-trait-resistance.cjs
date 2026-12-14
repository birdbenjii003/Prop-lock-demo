'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function resistance(own,rows,{role,stat,asOf,playerKey,opponent,position,goalieRole=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false};
 const empty=status=>({...base,status,opponentProfile:null,similarClass:null,otherClasses:null,direct:null,classification:'UNCONFIRMED'});
 if(!opponent)return empty('OPPONENT_REQUIRED');
 if(!fields[role]?.includes(stat)||!validDate(asOf))return empty('INVALID_INPUT');
 if(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 const key=r=>r.playerKey+':'+r.gameId;
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf),history=own.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const valid=a=>new Set(a.map(key)).size===a.length&&a.every(r=>validDate(r.date)&&Number.isFinite(r.stats?.[stat])&&r.stats[stat]>=0);
 if(!valid(relevant)||!valid(history))return empty('HISTORY_CONFLICT');
 const same=r=>role==='SKATER'?r.position===position:r.goalieRole===goalieRole;
 const last=history.at(-1);let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const current=last&&same(last)?history.slice(start):[];
 const groups=new Map();
 for(const r of relevant.filter(r=>r.playerKey!==playerKey)){const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 function residual(a,i){
  const g=a[i],prior=a.slice(0,i).filter(r=>r.date<g.date);let j=prior.length;
  while(j>0&&prior[j-1].team===g.team&&prior[j-1].position===g.position&&prior[j-1].goalieRole===g.goalieRole)j--;
  const b=prior.slice(j).filter(r=>r.opp!==g.opp).slice(-10);
  if(b.length<5)return null;
  const expected=b.reduce((s,r)=>s+r.stats[stat],0)/b.length;
  return {playerKey:g.playerKey,gameId:g.gameId,date:g.date,opp:g.opp,expected,actual:g.stats[stat],delta:g.stats[stat]-expected};
 }
 const peers=new Map();
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
  for(let i=0;i<a.length;i++){if(!same(a[i]))continue;const r=residual(a,i);if(r){const b=peers.get(r.opp)??[];b.push(r);peers.set(r.opp,b);}}
 }
 const direction=x=>x>1e-9?'HIGHER':x< -1e-9?'LOWER':'NEUTRAL';
 function profile(team,cutoff){
  const a=(peers.get(team)??[]).filter(r=>r.date<cutoff);
  const players=new Set(a.map(r=>r.playerKey)).size,games=new Set(a.map(r=>r.gameId)).size;
  if(a.length<15||players<5||games<5)return null;
  const expected=a.reduce((s,r)=>s+r.expected,0)/a.length,delta=a.reduce((s,r)=>s+r.delta,0)/a.length;
  // Provisional materiality floor, not a significance test.
  const threshold=Math.max(.25,.1*expected);
  return {appearances:a.length,players,games,expected,delta,threshold,kind:delta>threshold?'HIGH_PRODUCTION':delta< -threshold?'LOW_PRODUCTION':'NEUTRAL'};
 }
 const opponentProfile=profile(opponent,asOf);
 if(!opponentProfile)return empty('INSUFFICIENT_OPPONENT_PROFILE');
 const matched=[],other=[],direct=[];let withheld=0;
 for(let i=0;i<current.length;i++){
  const r=residual(current,i);if(!r){withheld++;continue;}
  const p=profile(r.opp,r.date);
  if(!p){withheld++;continue;}
  const z={...r,opponentClass:p.kind,peerDelta:p.delta};
  if(r.opp===opponent)direct.push(z);
  else (p.kind===opponentProfile.kind?matched:other).push(z);
 }
 function summarize(a){
  const games=new Set(a.map(r=>r.gameId)).size,teams=new Set(a.map(r=>r.opp)).size,ready=games>=5;
  const mean=k=>a.reduce((s,r)=>s+r[k],0)/a.length;
  return {appearances:a.length,games,teams,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',expected:ready?mean('expected'):null,actual:ready?mean('actual'):null,delta:ready?mean('delta'):null,peerDelta:ready?mean('peerDelta'):null,positive:ready?a.filter(r=>r.delta>0).length:null,negative:ready?a.filter(r=>r.delta<0).length:null,residualDistribution:ready?describe(a.map(r=>r.delta)):null};
 }
 const similarClass=summarize(matched),otherClasses=summarize(other),directSample=summarize(direct);
 let classification='UNCONFIRMED';
 if(similarClass.delta!==null&&similarClass.teams>=2&&opponentProfile.kind!=='NEUTRAL'){
  const d=direction(similarClass.delta),n=similarClass.appearances;
  if(opponentProfile.kind==='LOW_PRODUCTION'&&d==='HIGHER'&&similarClass.positive/n>=.6)classification='OBSERVED_RESISTANCE';
  else if(opponentProfile.kind==='LOW_PRODUCTION'&&d==='LOWER'&&similarClass.negative/n>=.6)classification='OBSERVED_VULNERABILITY';
  else if(opponentProfile.kind==='HIGH_PRODUCTION'&&d==='HIGHER'&&similarClass.positive/n>=.6)classification='OBSERVED_ALIGNED_ADVANTAGE';
  else if(opponentProfile.kind==='HIGH_PRODUCTION'&&d==='LOWER'&&similarClass.negative/n>=.6)classification='OBSERVED_COUNTER_TREND';
  else classification='MIXED_OR_NEUTRAL';
 }
 return {...base,status:'EXPLORATORY_TRAIT_RESISTANCE',opponentProfile,similarClass,otherClasses,direct:directSample,classification,withheld,classifiedAppearances:matched.length+other.length+direct.length,limitations:['Opponent classes use prior peer residuals, excluding target player, and are recomputed before each historical appearance.','Current opponent class selects the historical class of interest; not an independent forecast.','Direct opponent games are separate. Class similarity is not tactical equivalence.','Thresholds and 60 percent consistency rule are provisional descriptive criteria.','No causal or predictive adjustment.']};
}
module.exports={resistance};
