'use strict';
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const sum=(a,k)=>a.reduce((s,r)=>s+r.stats[k],0);
function context(own,rows,{role,opponent,asOf}){
 const a=own.slice(-10),shots=role==='SKATER'?sum(a,'shots'):sum(a,'shotsAgainst');
 const traits={games:a.length,minutes:mean(a.map(r=>r.seconds/60)),shotsPer60:a.length?shots*3600/a.reduce((s,r)=>s+r.seconds,0):null,shootingPercentage:role==='SKATER'&&shots>=20?100*sum(a,'goals')/shots:null,savePercentage:role==='GOALIE'&&shots>=50?100*sum(a,'saves')/shots:null};
 const special=a.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
 traits.powerPlay={games:special.length,averageMinutes:special.length>=5?mean(special.map(r=>r.powerPlaySeconds/60)):null,goals:special.length>=5?sum(special,'powerPlayGoals'):null};
 const games=new Map();
 for(const r of rows){if(r.role!=='GOALIE'||r.date>=asOf||!opponent||r.team!==opponent)continue;if(!games.has(r.gameId))games.set(r.gameId,[]);games.get(r.gameId).push(r);}
 const allowed=[];
 for(const group of games.values()){
  if(group.filter(r=>r.goalieRole==='STARTER').length!==1||group.some(r=>r.date!==group[0].date||r.opp!==group[0].opp)||group.reduce((s,r)=>s+r.seconds,0)<3300)continue;
  allowed.push(sum(group,'shotsAgainst'));
 }
 const gaps=[];for(let i=1;i<a.length;i++)if(a[i].team===a[i-1].team)gaps.push((Date.parse(a[i].date)-Date.parse(a[i-1].date))/86400000);
 return {traits,opponent:{games:allowed.length,shotsAgainstGoaliesAverage:allowed.length>=5?mean(allowed):null},appearanceGaps:{observations:gaps.length,consecutiveCalendarDays:gaps.filter(n=>n===1).length,verifiedTeamRest:false},adjustment:null,limitations:['Shot totals against goalies exclude empty-net shots.','Appearance gaps are not verified team rest.','Power-play time is source-reported, not inferred.','Rates are descriptive and do not adjust predictions.']};
}
module.exports={context};
