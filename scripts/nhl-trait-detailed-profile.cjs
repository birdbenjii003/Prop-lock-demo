'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
function detailedProfile(rows,{role,asOf,goalieRole=null}){
 const a=rows.filter(r=>r.role===role&&r.date<asOf).sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));
 const last=a.at(-1),base={role,productionEnabled:false,adjustment:null,verifiedTacticalTraits:false};
 if(!last||!fields[role])return {...base,status:'NO_HISTORY',current:null,recent:null,previous:null};
 if(role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))return {...base,status:'GOALIE_ROLE_REQUIRED',current:null,recent:null,previous:null};
 if(role==='SKATER'&&!['C','L','R','D'].includes(last.position))return {...base,status:'POSITION_UNAVAILABLE',current:null,recent:null,previous:null};
 let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=a.slice(start);
 function summarize(b){
  const n=b.length,seconds=b.reduce((s,r)=>s+r.seconds,0),ready=n>=5;
  const totals=Object.fromEntries(fields[role].map(k=>[k,b.reduce((s,r)=>s+r.stats[k],0)]));
  const pp=role==='SKATER'?b.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds):[];
  const shots=totals[role==='SKATER'?'shots':'shotsAgainst'];
  return {games:n,status:ready?'OBSERVED_PROFILE':'INSUFFICIENT_SAMPLE',minutes:ready?describe(b.map(r=>r.seconds/60)):null,ratesPer60:ready&&seconds>0?Object.fromEntries(fields[role].map(k=>[k,totals[k]*3600/seconds])):null,production:ready?Object.fromEntries(fields[role].map(k=>[k,describe(b.map(r=>r.stats[k]))])):null,
  efficiency:{metric:role==='SKATER'?'SHOOTING_FRACTION':'SAVE_FRACTION',attempts:shots,value:ready&&shots>=(role==='SKATER'?20:50)?totals[role==='SKATER'?'goals':'saves']/shots:null},
  powerPlay:role==='SKATER'?{knownGames:pp.length,share:pp.length>=5?pp.reduce((s,r)=>s+r.powerPlaySeconds,0)/pp.reduce((s,r)=>s+r.seconds,0):null}:null};
 }
 return {...base,status:current.length>=5?'DESCRIPTIVE_TRAIT_PROFILE':'INSUFFICIENT_CURRENT_ROLE',team:last.team,position:last.position,goalieRole:last.goalieRole??null,roleBoundaryDetected:current.length<a.length,current:summarize(current),recent:summarize(current.slice(-10)),previous:summarize(current.slice(-20,-10)),missing:['TRACKING_SPEED','SHOT_LOCATION','SHOT_DANGER','TACTICAL_ASSIGNMENTS','CONFIRMED_UPCOMING_ROLE'],limitations:['Box-score production and ice-time rates are observed trait proxies, not measured tactical skills.','Five appearances and efficiency attempt thresholds are provisional.','No new matching weights or predictions.']};
}
module.exports={detailedProfile};
