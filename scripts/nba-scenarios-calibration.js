'use strict';
// Historical interval audit, not a validated live forecast.
function nbaScenariosCalibration(profile,line,{asOf,team}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,range:null,projection_enabled:false,overProbability:null,underProbability:null});
 const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!Array.isArray(profile.records)||!date(asOf)||!('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' ').includes(team))||!Number.isFinite(line)||line<0)return fail('INVALID_INPUT');
 const seen=new Set(),dates=new Set(),rows=[];
 for(const r of profile.records){
  if(!r||!date(r.date))return fail('INVALID_DATE');
  if(r.date>=asOf)continue;
  if(typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||seen.has(r.gameId)||dates.has(r.date)||!Number.isInteger(r.value)||r.value<0||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100)return fail('INVALID_HISTORY');
  seen.add(r.gameId);dates.add(r.date);rows.push(r);
 }
 rows.sort((a,b)=>a.date.localeCompare(b.date));
 // Do not blend separated stints after trades or a return to a former team.
 const lastOther=rows.reduce((last,r,i)=>r.team!==team?i:last,-1);
 rows.splice(0,lastOther+1);
 // Use only preceding appearances to predict each target. No actual target minutes.
 const predict=prior=>{
  const last=prior.slice(-10),sum=k=>last.reduce((a,r)=>a+r[k],0);
  const mins=prior.slice(-5).reduce((a,r)=>a+r.minutes,0)/5;
  return sum('value')/sum('minutes')*Math.min(48,mins);
 };
 if(rows.length<50)return {...fail('INSUFFICIENT_HISTORY'),games:rows.length,minimumGames:50};
 const errors=[];
 for(let i=10;i<rows.length;i++)errors.push({date:rows[i].date,actual:rows[i].value,estimate:predict(rows.slice(0,i))});
 // Freeze residual width before the final 20-game evaluation block.
 const calibration=errors.slice(0,-20),holdout=errors.slice(-20);
 const residuals=calibration.map(r=>Math.abs(r.actual-r.estimate)).sort((a,b)=>a-b);
 const rank=Math.ceil((residuals.length+1)*0.8);
 const width=residuals[rank-1];
 const interval=estimate=>({low:Math.max(0,Math.floor(estimate-width)),high:Math.ceil(estimate+width)});
 const audit=holdout.map(r=>{const bounds=interval(r.estimate);return {...r,...bounds,covered:r.actual>=bounds.low&&r.actual<=bounds.high};});
 const covered=audit.filter(r=>r.covered).length;
 const estimate=predict(rows),range=interval(estimate);
 return {status:'HISTORICAL_INTERVAL_AUDIT',playerKey:profile.playerKey,stat:profile.stat,team,asOf,line,games:rows.length,estimate,range,targetCoverage:0.8,calibrationGames:calibration.length,holdoutGames:audit.length,holdoutCovered:covered,observedCoverage:covered/audit.length,meanAbsoluteError:audit.reduce((a,r)=>a+Math.abs(r.actual-r.estimate),0)/audit.length,holdout:audit,relation:range.low>line?'ENTIRELY_ABOVE':range.high<line?'ENTIRELY_BELOW':'TOUCHES_OR_CROSSES',projection_enabled:false,overProbability:null,underProbability:null,scenarioAdjustedRange:null,limitations:['Chronological historical audit of played games only; no DNP probability.','80% is a target, not guaranteed future coverage; temporal dependence and role changes may invalidate it.','No injury, rest, pace or rotation adjustment has been calibrated.','Historical source completeness and live deployment remain unverified.']};
}
module.exports={nbaScenariosCalibration};
