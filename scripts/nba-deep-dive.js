'use strict';
function nbaDeepDive(profile,line,{opponent=null,asOf=null}={}){
 const empty={status:'UNAVAILABLE',projection_enabled:false,overProbability:null,underProbability:null};
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!Array.isArray(profile.records)||!Number.isFinite(line)||line<0)return empty;
 const dateValid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 if(asOf!==null&&!dateValid(asOf))return empty;
 const seen=new Map(),duplicate=new Set();let invalid=0;
 for(const r of profile.records){
  if(!r||typeof r.gameId!=='string'||!/^\d+$/.test(r.gameId)||!dateValid(r.date)||!Number.isInteger(r.value)||r.value<0||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100){invalid++;continue;}
  if(asOf!==null&&r.date>=asOf)continue;
  if(seen.has(r.gameId))duplicate.add(r.gameId);else seen.set(r.gameId,r);
 }
 const rows=[...seen.values()].filter(r=>!duplicate.has(r.gameId)).sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId));
 const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
 const summary=a=>({games:a.length,average:mean(a.map(r=>r.value)),minutes:mean(a.map(r=>r.minutes)),above:a.filter(r=>r.value>line).length,below:a.filter(r=>r.value<line).length,equal:a.filter(r=>r.value===line).length,perMinute:a.length?a.reduce((s,r)=>s+r.value,0)/a.reduce((s,r)=>s+r.minutes,0):null});
 const all=summary(rows),last5=summary(rows.slice(-5)),last10=summary(rows.slice(-10)),last20=summary(rows.slice(-20)),previous5=summary(rows.slice(-10,-5));
 const headToHead=opponent?summary(rows.filter(r=>r.opp===opponent)):null;
 const historical=all.games>=5?.55*last10.average+.30*last5.average+.15*all.average:null;
 const minutesReference=last10.games>=5?last5.minutes*last10.perMinute:null;
 const vals=rows.slice(-10).map(r=>r.value).sort((a,b)=>a-b);
 const q=p=>{const i=(vals.length-1)*p,k=Math.floor(i);return vals[k]+(vals[Math.min(k+1,vals.length-1)]-vals[k])*(i-k);};
 const band=vals.length>=8?{low:q(.2),high:q(.8),label:'Observed L10 20th–80th percentile'}:null;
 const conflicts=[];
 if(previous5.games===5&&last5.games===5){
  if(previous5.average>0&&Math.abs(last5.average/previous5.average-1)>=.2)conflicts.push('RECENT_PRODUCTION_CHANGE');
  if(previous5.average>0&&previous5.minutes>0){const a=last5.average/previous5.average-1,b=last5.minutes/previous5.minutes-1;if((a>=.15&&b<=-.15)||(a<=-.15&&b>=.15))conflicts.push('MINUTES_PRODUCTION_DISAGREEMENT');}
 }
 if(historical!==null&&minutesReference!==null&&(historical-line)*(minutesReference-line)<0)conflicts.push('REFERENCES_STRADDLE_LINE');
 const limitations=['Recorded games only; missing participation history may bias summaries.','Minutes measure exposure, not possession or shot quality.','References and historical bands are not calibrated forecasts.'];
 if(invalid||duplicate.size)limitations.push('Invalid or duplicate observations excluded.');
 if(all.games<10)limitations.push('Fewer than ten eligible games.');
 return {...empty,status:all.games<5?'INSUFFICIENT_HISTORY':conflicts.length?'CONFLICTING_EVIDENCE':'DESCRIPTIVE_HISTORY',line,playerKey:profile.playerKey,stat:profile.stat,all,last5,last10,last20,previous5,headToHead,historical,minutesReference,band,conflicts,limitations,invalid,duplicateGames:duplicate.size,latestDate:rows.at(-1)?.date||null};
}
if(typeof module!=='undefined')module.exports={nbaDeepDive};
