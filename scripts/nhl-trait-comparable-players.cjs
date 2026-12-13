'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
// Compare recent observed role profiles, without using opponent outcomes to select peers.
function cohort(a,{role,stat,asOf,goalieRole=null}){
  const ordered=a.filter(r=>r.role===role&&r.date<asOf).sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
  const last=ordered.at(-1);
  if(!last||(role==='GOALIE'&&last.goalieRole!==goalieRole)||(role==='SKATER'&&!['C','L','R','D'].includes(last.position)))return null;
  let i=ordered.length-1;
  while(i>0&&ordered[i-1].team===last.team&&ordered[i-1].position===last.position&&ordered[i-1].goalieRole===last.goalieRole)i--;
  const recent=ordered.slice(i).slice(-10);
  if(recent.length<5)return null;
  const seconds=recent.reduce((s,r)=>s+r.seconds,0),sum=k=>recent.reduce((s,r)=>s+r.stats[k],0),shots=sum(role==='SKATER'?'shots':'shotsAgainst');
  const pp=recent.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
  const metrics={minutes:seconds/60/recent.length,propRate:sum(stat)*3600/seconds,shotRate:shots*3600/seconds,efficiency:shots>=(role==='SKATER'?20:50)?sum(role==='SKATER'?'goals':'saves')/shots:null,powerPlayShare:role==='SKATER'&&pp.length>=5?pp.reduce((s,r)=>s+r.powerPlaySeconds,0)/pp.reduce((s,r)=>s+r.seconds,0):null};
  return {games:recent.length,team:last.team,position:last.position,goalieRole:last.goalieRole??null,metrics};
 }
function matchingSpec(target,role,stat){
 const limits={minutes:Math.max(2,target.metrics.minutes*.25),propRate:Math.max(.5,target.metrics.propRate*.3),shotRate:Math.max(2,target.metrics.shotRate*.3),efficiency:role==='SKATER'?.05:.04,powerPlayShare:.1};
 const required=['minutes','propRate',...(stat===(role==='SKATER'?'shots':'shotsAgainst')?[]:['shotRate'])];
 return {limits,required,metrics:[...required,'efficiency',...(role==='SKATER'?['powerPlayShare']:[])]};
}
function matchProfile(target,p,spec){
 if(!p||p.position!==target.position||p.goalieRole!==target.goalieRole)return null;
 const {limits,required,metrics}=spec;
 const compared=metrics.filter(k=>Number.isFinite(target.metrics[k])&&Number.isFinite(p.metrics[k]));
 if(!required.every(k=>compared.includes(k)))return null;
 const distances=Object.fromEntries(compared.map(k=>[k,Math.abs(p.metrics[k]-target.metrics[k])/limits[k]]));
 if(compared.some(k=>distances[k]>1))return null;
 const unavailable=metrics.filter(k=>!compared.includes(k));
 return {distance:compared.reduce((s,k)=>s+distances[k],0)/compared.length,distances,compared,unavailable,evidenceLevel:unavailable.length?'PARTIAL_PROFILE':'ALL_SELECTED_METRICS'};
}
function comparablePlayers(own,rows,{role,stat,asOf,playerKey,goalieRole=null}){
 const base={productionEnabled:false,adjustment:null,independentEvidence:false,verifiedTacticalTraits:false};
 const empty=status=>({...base,status,peers:[],eligiblePlayers:0});
 if(!fields[role]?.includes(stat))return empty('INVALID_STAT');
 if(role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))return empty('GOALIE_ROLE_REQUIRED');
 const opts={role,stat,asOf,goalieRole};
 const target=cohort(own,opts);
 if(!target)return empty('INSUFFICIENT_PLAYER_TRAITS');
 const grouped=new Map();
 for(const r of rows){if(r.role!==role||r.date>=asOf||r.playerKey===playerKey)continue;const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 const spec=matchingSpec(target,role,stat),{limits}=spec,peers=[];
 let eligiblePlayers=0;
 for(const [key,a] of grouped){
  if(new Set(a.map(r=>r.gameId)).size!==a.length)continue;
  const p=cohort(a,opts);
  if(!p||p.position!==target.position||p.goalieRole!==target.goalieRole)continue;
  eligiblePlayers++;
  const match=matchProfile(target,p,spec);
  if(match)peers.push({playerKey:key,...p,...match});
 }
 peers.sort((a,b)=>a.unavailable.length-b.unavailable.length||a.distance-b.distance||a.playerKey.localeCompare(b.playerKey));
 return {...base,status:peers.length>=5?'DESCRIPTIVE_COMPARABLE_POOL':'LIMITED_COMPARABLE_POOL',target,eligiblePlayers,matchedPlayers:peers.length,peers,limits,limitations:['Distances are provisional normalized differences, not probabilities or validated similarity scores.','Missing optional traits are flagged, not assumed equal.','Current profiles describe prior appearances only, not historical matchup-time profiles.','No opponent outcomes used for selection; no predictive adjustment.']};
}
module.exports={comparablePlayers,cohort,matchingSpec,matchProfile};
