'use strict';
const {describe}=require('./nhl-deep-dive-distribution.cjs');
function environment(rows,{stat,line,role}){
 const a=[...rows].sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId)),last=a.at(-1);
 let start=a.length-1;
 while(start>0&&a[start-1].team===last.team&&a[start-1].position===last.position&&a[start-1].goalieRole===last.goalieRole)start--;
 const current=last?a.slice(start):[],window=current.slice(-20);
 const validLine=Number.isFinite(line)&&line>=0;
 function split(id,b){
  const n=b.length,values=b.map(r=>r.stats[stat]),seconds=b.reduce((s,r)=>s+r.seconds,0);
  return {id,games:n,status:n>=5?'OBSERVED':'LIMITED',production:n>=5?describe(values):null,minutes:n>=5?seconds/60/n:null,per60:n>=5&&seconds>0?values.reduce((s,v)=>s+v,0)*3600/seconds:null,lineComparison:n>=5&&validLine?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 const home=window.filter(r=>r.venueSide==='home'),away=window.filter(r=>r.venueSide==='away');
 const splits=[split('HOME',home),split('AWAY',away)];
 const pp=role==='SKATER'?window.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds):[];
 if(role==='SKATER')splits.push(split('NO_POWER_PLAY_EXPOSURE',pp.filter(r=>r.powerPlaySeconds===0)),split('POWER_PLAY_EXPOSURE',pp.filter(r=>r.powerPlaySeconds>0)));
 const gaps=[];for(let i=1;i<current.length;i++){const r=current[i],days=(Date.parse(r.date)-Date.parse(current[i-1].date))/86400000;if(window.includes(r)&&Number.isInteger(days)&&days>0)gaps.push({r,days});}
 splits.push(split('CONSECUTIVE_APPEARANCE_DAY',gaps.filter(g=>g.days===1).map(g=>g.r)),split('LONGER_APPEARANCE_GAP',gaps.filter(g=>g.days>1).map(g=>g.r)));
 const contrasts=[];
 for(const [x,y] of [[0,1],...(role==='SKATER'?[[2,3]]:[]),[splits.length-2,splits.length-1]]){
  const l=splits[x],r=splits[y];if(l.production&&r.production)contrasts.push({groups:[l.id,r.id],productionDelta:r.production.mean-l.production.mean,minutesDelta:r.minutes-l.minutes,per60Delta:r.per60-l.per60,oppositeSides:validLine&&(l.production.mean-line)*(r.production.mean-line)<0});
 }
 return {status:window.length>=5?'DESCRIPTIVE_ENVIRONMENT':'INSUFFICIENT_CURRENT_ROLE',windowGames:window.length,splits,contrasts,coverage:{venueKnown:home.length+away.length,powerPlayKnown:role==='SKATER'?pp.length:null,appearanceGapsKnown:gaps.length},upcoming:{venue:null,teamRest:null,travel:null,weather:null,lineup:null},verifiedTeamRest:false,productionEnabled:false,adjustment:null,limitations:['Appearance gaps are not team rest; missed games may intervene.','Power-play exposure is observed, not an upcoming assignment.','No verified upcoming venue, travel, weather or lineup.','Historical contrasts are not causal adjustments.']};
}
module.exports={environment};
