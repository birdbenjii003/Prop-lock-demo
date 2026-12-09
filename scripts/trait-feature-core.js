'use strict';
(function(root){
function windowFeatures(series,features,{before,limit=10,minGames=5,scale=1}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason});
 if(!Array.isArray(series)||!Array.isArray(features)||!features.length||new Set(features).size!==features.length||!Number.isInteger(limit)||limit<minGames||!Number.isInteger(minGames)||minGames<1||!Number.isFinite(scale)||scale<=0||typeof before!=='string')return fail('INVALID_FEATURE_INPUT');
 const maps=new Map();
 for(const f of features){
  const matches=series.filter(p=>p.stat===f);
  if(matches.length!==1||!Array.isArray(matches[0].records))return fail('FEATURE_SERIES_MISSING_OR_DUPLICATE');
  const m=new Map();
  for(const r of matches[0].records){
   if(!r||typeof r.gameId!=='string'||m.has(r.gameId)||typeof r.date!=='string'||!Number.isFinite(Date.parse(r.date))||!Number.isFinite(r.minutes)||r.minutes<=0||!Number.isFinite(r.value)||r.value<0)return fail('INVALID_FEATURE_RECORD');
   m.set(r.gameId,r);
  }
  maps.set(f,m);
 }
 const base=[...maps.get(features[0]).values()].filter(r=>r.date<before).sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId)).slice(-limit);
 if(base.length<minGames)return fail('INSUFFICIENT_FEATURE_HISTORY');
 if(new Set(base.map(r=>r.date)).size!==base.length||base.some(r=>r.team!==base.at(-1).team))return fail('FEATURE_ROLE_WINDOW_CONFLICT');
 const exposure=base.reduce((s,r)=>s+r.minutes,0),rates={};
 for(const f of features){
  let total=0;
  for(const r of base){
   const x=maps.get(f).get(r.gameId);
   if(!x||x.date!==r.date||x.team!==r.team||x.opp!==r.opp||Math.abs(x.minutes-r.minutes)>0.00001)return fail('FEATURE_ALIGNMENT_CONFLICT');
   total+=x.value;
  }
  rates[f]=total/exposure*scale;
 }
 return {status:'OBSERVED_FEATURES',games:base.length,team:base.at(-1).team,latestDate:base.at(-1).date,averageMinutes:exposure/base.length,rates};
}
function compare(a,b,tolerances){
 if(a?.status!=='OBSERVED_FEATURES'||b?.status!=='OBSERVED_FEATURES'||!tolerances)return {status:'UNAVAILABLE'};
 const distances={};
 for(const [f,t] of Object.entries(tolerances)){
  if(!Number.isFinite(a.rates[f])||!Number.isFinite(b.rates[f])||!Number.isFinite(t)||t<=0)return {status:'UNAVAILABLE'};
  distances[f]=Math.abs(a.rates[f]-b.rates[f])/t;
 }
 return {status:'COMPARED',matches:Object.values(distances).every(d=>d<=1),distances};
}
const api={windowFeatures,compare};
if(typeof module!=='undefined')module.exports=api;else root.traitFeatureCore=api;
})(typeof window!=='undefined'?window:null);
