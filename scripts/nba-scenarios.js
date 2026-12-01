'use strict';
function nbaScenarios(profile,line,{asOf=null,customMinutes=null}={}){
 const empty={status:'UNAVAILABLE',projection_enabled:false,overProbability:null,underProbability:null,scenarios:[],range:null,requiredMinutes:null};
 const dateValid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!Array.isArray(profile.records)||!Number.isFinite(line)||line<0||(asOf!==null&&!dateValid(asOf))||(customMinutes!==null&&(!Number.isFinite(customMinutes)||customMinutes<0||customMinutes>48)))return empty;
 const seen=new Set();
 const rows=[];
 for(const r of profile.records){
  if(!r||!dateValid(r.date)||typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||!Number.isInteger(r.value)||r.value<0||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100)return empty;
  if(asOf!==null&&r.date>=asOf)continue;
  if(seen.has(r.gameId))return empty;
  seen.add(r.gameId);rows.push(r);
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
 const summary=a=>({games:a.length,average:a.length?a.reduce((s,r)=>s+r.value,0)/a.length:null,minutes:a.length?a.reduce((s,r)=>s+r.minutes,0)/a.length:null});
 const gaps={consecutiveDates:[],twoDayGap:[],threePlusDayGap:[]};
 for(let i=1;i<rows.length;i++){
  const days=(Date.parse(rows[i].date)-Date.parse(rows[i-1].date))/86400000;
  if(rows[i].team!==rows[i-1].team||days<=0)continue;
  gaps[days===1?'consecutiveDates':days===2?'twoDayGap':'threePlusDayGap'].push(rows[i]);
 }
 const appearanceGaps=Object.fromEntries(Object.entries(gaps).map(([k,a])=>[k,summary(a)]));
 const recent=rows.slice(-10),current=rows.slice(-5),base={...empty,appearanceGaps,latestDate:rows.at(-1)?.date||null,line,playerKey:profile.playerKey,stat:profile.stat,limitations:['Appearance gaps are not verified team rest days; missed games may distort them.','Injury, rotation, pace and game margin context not available.','Minute assumptions hold historical production per minute constant; no calibrated forecast.']};
 if(recent.length<5)return {...base,status:'INSUFFICIENT_HISTORY'};
 const rate=recent.reduce((s,r)=>s+r.value,0)/recent.reduce((s,r)=>s+r.minutes,0);
 const minutes=summary(current).minutes;
 const baseline=Math.min(48,minutes),clamp=v=>Math.max(0,Math.min(48,v));
 const assumptions=[['Reduced minutes',clamp(baseline-8)],['Recent minutes reference',baseline],['Increased minutes',clamp(baseline+6)]];
 if(customMinutes!==null)assumptions.push(['Custom minutes',customMinutes]);
 const scenarios=assumptions.map(([label,minutes])=>({label,minutes,estimate:minutes*rate,difference:minutes*rate-line,relation:minutes*rate>line?'ABOVE':minutes*rate<line?'BELOW':'EQUAL'}));
 const estimates=scenarios.slice(0,3).map(x=>x.estimate);
 return {...base,status:'ILLUSTRATIVE_NOT_CALIBRATED',rate,observedRecentMinutes:minutes,scenarios,range:{low:Math.min(...estimates),high:Math.max(...estimates)},requiredMinutes:rate>0?line/rate:null,strictAboveMinutes:rate>0?(Math.floor(line)+1)/rate:null,assumptionConflict:scenarios.some(x=>x.relation==='ABOVE')&&scenarios.some(x=>x.relation==='BELOW')};
}
if(typeof module!=='undefined')module.exports={nbaScenarios};
