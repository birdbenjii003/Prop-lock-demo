'use strict';
// Descriptive, non-causal splits. Never infer team rest from player appearances.
function conditions(own,{stat,line,role,opponent}){
 const latest=own.at(-1), a=own.filter(r=>r.team===latest?.team).slice(-20);
 const split=(label,rows)=>{
  const n=rows.length, values=rows.map(r=>r.stats[stat]).sort((x,y)=>x-y);
  return {label,games:n,status:n>=5?'OBSERVED_CONDITION':'INSUFFICIENT_SAMPLE',average:n>=5?values.reduce((s,v)=>s+v,0)/n:null,range:n>=5?{low:values[Math.floor((n-1)*.1)],high:values[Math.ceil((n-1)*.9)]}:null,above:n>=5?values.filter(v=>v>line).length:null,below:n>=5?values.filter(v=>v<line).length:null,equal:n>=5?values.filter(v=>v===line).length:null};
 };
 const splits=[split('Home',a.filter(r=>r.venueSide==='home')),split('Away',a.filter(r=>r.venueSide==='away'))];
 if(opponent)splits.push(split('Same opponent',a.filter(r=>r.opp===opponent)));
 if(role==='SKATER'){
  const known=a.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
  splits.push(split('No recorded power-play time',known.filter(r=>r.powerPlaySeconds===0)),split('Recorded power-play time',known.filter(r=>r.powerPlaySeconds>0)));
 }
 const usable=splits.filter(s=>s.average!==null);
 const conflict=usable.some(s=>s.average>line)&&usable.some(s=>s.average<line);
 return {status:usable.length?'DESCRIPTIVE_CONDITIONS':'INSUFFICIENT_SAMPLE',windowGames:a.length,splits,conflict,adjustment:null,verifiedTeamRest:false,limitations:['Historical associations, not causal adjustments.','Missing power-play time is excluded, not treated as zero.','Upcoming venue, lineup and team rest require verification.']};
}
module.exports={conditions};
