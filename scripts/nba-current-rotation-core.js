'use strict';
// Descriptive comparisons only. Absence is never inferred from missing box-score rows.
function nbaScenariosRotation(profile,teammateId,dataset,{asOf,team,minGames=5,line=null}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,withTeammate:null,withoutTeammate:null,delta:null,projection_enabled:false});
 const date=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
 const id=x=>typeof x==='string'&&/^\d+$/.test(x);
 const teams=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
 const selected=profile?.playerKey?.slice(4);
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey||'')||!id(teammateId)||teammateId===selected||!teams.has(team)||!date(asOf)||!Number.isInteger(minGames)||minGames<5||!Array.isArray(profile.records)||!(line===null||(Number.isFinite(line)&&line>=0)))return fail('INVALID_RESEARCH_INPUT');
 if(dataset?.provider!=='ESPN'||dataset.team!==team||!Array.isArray(dataset.games))return fail('PARTICIPATION_SOURCE_MISSING');
 const records=new Map();
 for(const r of profile.records){
  if(!r||!id(r.gameId)||!date(r.date)||records.has(r.gameId)||!Number.isFinite(r.minutes)||r.minutes<=0||r.minutes>100||!Number.isInteger(r.value)||r.value<0)return fail('INVALID_PLAYER_HISTORY');
  records.set(r.gameId,r);
 }
 const seen=new Set(),withRows=[],withoutRows=[];
 let excluded=0;
 for(const g of dataset.games){
  if(!g||!id(g.gameId)||seen.has(g.gameId)||!date(g.date)||g.team!==team||g.status!=='FINAL'||!Array.isArray(g.players))return fail('INVALID_GAME_EVIDENCE');
  seen.add(g.gameId);
  if(g.date>=asOf)continue;
  const members=new Map();
  for(const p of g.players){
   if(!p||!id(p.id)||members.has(p.id)||!['PLAYED','DNP','INACTIVE','UNKNOWN'].includes(p.participation))return fail('INVALID_PARTICIPATION');
   if(p.participation==='PLAYED'&&(!Number.isFinite(p.minutes)||p.minutes<=0||p.minutes>100))return fail('INVALID_MINUTES');
   if(['DNP','INACTIVE'].includes(p.participation)&&p.minutes!==0)return fail('INVALID_ABSENCE');
   members.set(p.id,p);
  }
  const r=records.get(g.gameId),p=members.get(selected),t=members.get(teammateId);
  if(!r||r.team!==team||!p||p.participation!=='PLAYED'||!t||t.participation==='UNKNOWN'){excluded++;continue;}
  if(r.date!==g.date||Math.abs(r.minutes-p.minutes)>0.05)return fail('PLAYER_GAME_CONFLICT');
  if(!['fga','fta','tov'].every(k=>Number.isInteger(p[k])&&p[k]>=0&&p[k]<=100))return fail('OPPORTUNITY_FIELDS_INVALID');
  const row={...r,fga:p.fga,fta:p.fta,tov:p.tov};
  (t.participation==='PLAYED'?withRows:withoutRows).push(row);
 }
 const summary=rows=>{
  const n=rows.length,sum=k=>rows.reduce((a,r)=>a+r[k],0);
  if(!n)return {games:0};
  return {games:n,average:sum('value')/n,averageMinutes:sum('minutes')/n,averageFGA:sum('fga')/n,averageFTA:sum('fta')/n,averageTOV:sum('tov')/n,productionPerMinute:sum('value')/sum('minutes'),shotAttemptsPerMinute:sum('fga')/sum('minutes'),aboveLineRate:line===null?null:rows.filter(r=>r.value>line).length/n};
 };
 const a=summary(withRows),b=summary(withoutRows);
 const enough=a.games>=minGames&&b.games>=minGames;
 const delta=enough?Object.fromEntries(['average','averageMinutes','averageFGA','averageFTA','averageTOV','productionPerMinute','shotAttemptsPerMinute'].map(k=>[k,b[k]-a[k]])):null;
 return {status:enough?'DESCRIPTIVE_ROTATION_SPLITS':'INSUFFICIENT_COMPARISON_SAMPLE',team,teammateId,asOf,withTeammate:a,withoutTeammate:b,excludedGames:excluded,delta,projection_enabled:false,automaticAdjustment:null,limitations:['Caller-supplied historical participation dataset requires separate acquisition verification.','Explicit DNP or inactive status is not necessarily injury-related.','Comparisons are observational and may reflect opponent, role or other lineup changes.','Shot attempts per minute is not official usage percentage.']};
}
if(typeof module!=='undefined')module.exports={nbaScenariosRotation};else window.nbaCurrentRotationCore=nbaScenariosRotation;
