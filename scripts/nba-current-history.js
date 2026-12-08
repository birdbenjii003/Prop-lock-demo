'use strict';
(function(root){
const readers={Points:r=>r.points,Rebounds:r=>r.rebounds,Assists:r=>r.assists,'Three Pointers Made':r=>r.threes,Steals:r=>r.steals,Blocks:r=>r.blocks,Turnovers:r=>r.turnovers,'Points + Rebounds + Assists':r=>r.points+r.rebounds+r.assists,'Points + Rebounds':r=>r.points+r.rebounds,'Points + Assists':r=>r.points+r.assists,'Rebounds + Assists':r=>r.rebounds+r.assists};
const canon=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
function extend(profile,rows,context,{now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,profile,added:0});
 if(profile?.source!=='historical'||profile.sport!=='NBA'||!/^nba:\d+$/.test(profile.playerKey)||!Object.hasOwn(readers,profile.stat)||!Array.isArray(profile.records)||!profile.records.length||context?.status!=='MATCHED_SOURCE_CONTEXT'||context.playerKey!==profile.playerKey||!Array.isArray(rows))return fail('INPUT_UNVERIFIED');
 const id=profile.playerKey.slice(4),records=new Map(profile.records.map(r=>[r.gameId,r]));
 if(records.size!==profile.records.length)return fail('DUPLICATE_BASE_HISTORY');
 const latest=profile.records.reduce((a,r)=>r.date>a?r.date:a,'');
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 const seen=new Set();let added=0;
 for(const r of rows.filter(r=>r?.playerId===id)){
  if(seen.has(r.gameId)||canon(r.name)!==canon(profile.name)||r.team!==context.team||r.completed!==true||!/^\d+$/.test(r.gameId)||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||new Date(r.date).toISOString().slice(0,10)!==r.date||r.date>=today||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100||!['points','rebounds','assists','threes','steals','blocks','turnovers'].every(k=>Number.isInteger(r[k])&&r[k]>=0)||r.threes*3>r.points||!r.opponent||r.opponent===r.team)return fail('CURRENT_ROW_CONFLICT');
  seen.add(r.gameId);
  const next={gameId:r.gameId,date:r.date,team:r.team,opp:r.opponent,minutes:r.minutes,value:readers[profile.stat](r)};
  const old=records.get(r.gameId);
  if(old){if(['date','team','opp','value'].some(k=>old[k]!==next[k])||Math.abs(old.minutes-next.minutes)>0.05)return fail('OVERLAP_CONFLICT');continue;}
  if(r.date<=latest)return fail('NON_APPEND_HISTORY');
  if([...records.values()].some(x=>x.date===r.date))return fail('DATE_CONFLICT');
  records.set(r.gameId,next);added++;
 }
 return {status:added?'RECENT_HISTORY_APPENDED':'NO_NEW_APPEARANCES',added,profile:{...profile,records:[...records.values()].sort((a,b)=>a.date.localeCompare(b.date))},coverageComplete:false};
}
if(typeof module!=='undefined')module.exports={extend};else root.nbaCurrentHistory={extend};
})(typeof window!=='undefined'?window:null);
