'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const day=d=>new Date(d+'T00:00:00Z').getUTCDay();
const axes=[
 {id:'weekday',value:d=>weekdays[day(d)],levels:weekdays},
 {id:'weekend',value:d=>[0,6].includes(day(d))?'weekend':'weekday',levels:['weekday','weekend']},
 {id:'month',value:d=>d.slice(5,7),levels:Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'))},
 {id:'fixed_calendar_date',value:d=>({'01-01':'New Year\'s Day','12-25':'Christmas Day','07-01':'Canada Day','07-04':'US Independence Day'}[d.slice(5)]??'other_date'),levels:["New Year's Day","Christmas Day","Canada Day","US Independence Day","other_date"]}
];
function calendarTraits(own,rows,{role,stat,line,asOf,playerKey,opponent,position,goalieRole=null,gameDate=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false};
 const missing=['VERIFIED_LOCAL_START_TIME','VERIFIED_PLAYER_BIRTH_DATE','COMPLETE_TEAM_SCHEDULE','MOVABLE_HOLIDAY_CALENDAR'];
 const empty=status=>({...base,status,player:null,ownTeam:null,opponent:null,missing});
 if(!fields[role]?.includes(stat)||!validDate(asOf)||(gameDate!==null&&(!validDate(gameDate)||gameDate<asOf)))return empty('INVALID_INPUT');
 if(role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 if(role==='SKATER'&&!['C','L','R','D'].includes(position))return empty('ROLE_UNAVAILABLE');
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf);
 const sameRole=r=>role==='SKATER'?r.position===position:r.goalieRole===goalieRole;
 const key=r=>r.playerKey+':'+r.gameId;
 if(relevant.some(r=>!validDate(r.date)||!Number.isFinite(r.stats?.[stat])||r.stats[stat]<0)||new Set(relevant.map(key)).size!==relevant.length)return empty('HISTORY_CONFLICT');
 const history=own.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 if(new Set(history.map(key)).size!==history.length||history.some(r=>!validDate(r.date)||!Number.isFinite(r.stats?.[stat])||r.stats[stat]<0))return empty('HISTORY_CONFLICT');
 const last=history.at(-1);let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const current=last&&sameRole(last)?history.slice(start):[];
 const mean=a=>a.reduce((s,r)=>s+r.value,0)/a.length;
 function summarize(a,scope){
  const n=a.length,games=new Set(a.map(r=>r.gameId)).size,players=new Set(a.map(r=>r.playerKey)).size;
  const ready=scope==='PLAYER'?games>=5:n>=15&&games>=5&&players>=5;
  const values=a.map(r=>r.value);
  return {appearances:n,games,players,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ready?describe(values):null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 function analyze(a,scope){
  const traits=[];
  for(const axis of axes)for(const level of axis.levels){
   const matched=a.filter(r=>axis.value(r.date)===level),other=a.filter(r=>axis.value(r.date)!==level);
   const m=summarize(matched,scope),o=summarize(other,scope),ready=m.production!==null&&o.production!==null;
   const delta=ready?mean(matched)-mean(other):null;
   traits.push({axis:axis.id,level,matched:m,other:o,delta,percentDifference:ready&&o.production.mean>0?delta/o.production.mean*100:null,direction:!ready?'UNCONFIRMED':Math.abs(delta)<1e-9?'NEUTRAL':delta>0?'HIGHER':'LOWER',appliesToRequestedDate:gameDate===null?null:axis.value(gameDate)===level});
  }
  return {scope,appearances:a.length,traits};
 }
 const values=a=>a.map(r=>({playerKey:r.playerKey,gameId:r.gameId,date:r.date,value:r.stats[stat]}));
 const peers=relevant.filter(r=>r.playerKey!==playerKey&&sameRole(r));
 return {...base,status:'EXPLORATORY_CALENDAR_TRAITS',gameDate,dateBasis:'SOURCE_GAME_DATE',player:analyze(values(current),'PLAYER'),ownTeam:last?analyze(values(peers.filter(r=>r.team===last.team)),'OWN_TEAM_ROLE'):null,opponent:opponent?analyze(values(peers.filter(r=>r.opp===opponent)),'OPPONENT_ALLOWED_ROLE'):null,missing,limitations:['Calendar splits use source game dates, not inferred local start times.','Team scopes describe accepted same-role player appearances, not complete team totals or wins.','Fixed dates are calendar labels, not verified local holiday observance.','Both sides must meet descriptive sample gates; no multiple-testing correction or independent validation yet.','Requested game date is optional and not inferred from research cutoff.']};
}
module.exports={calendarTraits};
