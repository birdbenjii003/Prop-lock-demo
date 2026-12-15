'use strict';
// Compare observed team opportunity shares on games with/without a recorded teammate.
function redistribution(own,rows,{asOf,role}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,absenceVerified:false};
 const empty=status=>({...base,status,comparisons:[],missing:['VERIFIED_LINEUPS','VERIFIED_INJURIES','SHIFT_ASSIGNMENTS']});
 if(role!=='SKATER')return empty('SKATER_SHARE_ONLY');
 if(typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf)return empty('INVALID_INPUT');
 const history=own.filter(r=>r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId)),last=history.at(-1);
 if(!last)return empty('INSUFFICIENT_HISTORY');
 const key=r=>r.playerKey+':'+r.gameId;
 if(new Set(history.map(key)).size!==history.length)return empty('HISTORY_CONFLICT');
 let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position)start--;
 const window=history.slice(start).slice(-40),lookup=new Map(window.map(r=>[r.gameId,r])),games=new Map();
 const accepted=rows.filter(r=>r.role==='SKATER'&&r.team===last.team&&r.date<asOf&&lookup.has(r.gameId));
 if(new Set(accepted.map(key)).size!==accepted.length)return empty('HISTORY_CONFLICT');
 for(const r of accepted){
  const g=lookup.get(r.gameId);
  if(r.date!==g.date||r.opp!==g.opp||!Number.isInteger(r.seconds)||r.seconds<=0||!Number.isInteger(r.stats?.shots)||r.stats.shots<0)return empty('HISTORY_CONFLICT');
  const a=games.get(r.gameId)??[];a.push(r);games.set(r.gameId,a);
 }
 const metrics=['iceTime','shots','powerPlay'];
 const value=(r,k)=>k==='iceTime'?r.seconds:k==='shots'?r.stats.shots:r.powerPlaySeconds;
 const valid=(r,k)=>Number.isInteger(value(r,k))&&value(r,k)>=0&&(k!=='powerPlay'||value(r,k)<=r.seconds);
 const eligible=window.filter(g=>{const a=games.get(g.gameId)??[];return a.length>=12&&a.some(r=>r.playerKey===last.playerKey);});
 const candidates=[...new Set(eligible.flatMap(g=>games.get(g.gameId).map(r=>r.playerKey)))].filter(k=>k!==last.playerKey).sort();
 function sample(list,player,k){
  const values=[];
  for(const g of list){
   const a=games.get(g.gameId),r=a.find(r=>r.playerKey===player);
   if(!r||!a.every(r=>valid(r,k)))continue;
   const denominator=a.reduce((s,r)=>s+value(r,k),0);
   if(denominator>0)values.push({share:value(r,k)/denominator,absolute:value(r,k)});
  }
  const n=values.length;
  return {games:n,meanShare:n>=5?values.reduce((s,v)=>s+v.share,0)/n:null,meanAbsolute:n>=5?values.reduce((s,v)=>s+v.absolute,0)/n:null};
 }
 const comparisons=[];
 for(const teammate of candidates){
  const present=eligible.filter(g=>games.get(g.gameId).some(r=>r.playerKey===teammate)),unobserved=eligible.filter(g=>!games.get(g.gameId).some(r=>r.playerKey===teammate));
  if(present.length<5||unobserved.length<5)continue;
  const recipients=[last.playerKey,...candidates.filter(k=>k!==teammate)].map(playerKey=>{
   const measures=Object.fromEntries(metrics.map(k=>{
    const a=sample(present,playerKey,k),b=sample(unobserved,playerKey,k);
    return [k,{present:a,unobserved:b,shareDelta:a.meanShare!==null&&b.meanShare!==null?b.meanShare-a.meanShare:null,absoluteDelta:a.meanAbsolute!==null&&b.meanAbsolute!==null?b.meanAbsolute-a.meanAbsolute:null}];
   }));
   return {playerKey,measures};
  }).filter(r=>r.playerKey===last.playerKey||metrics.some(k=>r.measures[k].shareDelta!==null));
  comparisons.push({teammate,presentGames:present.length,unobservedGames:unobserved.length,unknownGames:window.length-eligible.length,recipients});
 }
 return {...base,status:comparisons.length?'DESCRIPTIVE_REDISTRIBUTION':'INSUFFICIENT_COMPARISON',windowGames:window.length,eligibleGames:eligible.length,comparisons,missing:['VERIFIED_LINEUPS','VERIFIED_INJURIES','SHIFT_ASSIGNMENTS'],limitations:['Shares are fractions of accepted observed skater totals, not verified complete team totals.','At least twelve observed skaters is a provisional coverage gate.','Recipient must be observed in each sampled game; no inferred zero for missing rows.','Power-play share requires every observed skater value known and a positive denominator.','Non-observation does not establish absence or injury; contrasts are not causal or predictive.']};
}
module.exports={redistribution};
