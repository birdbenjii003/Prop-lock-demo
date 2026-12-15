'use strict';
const axes={
 goalMargin:['negative','close','positive'],
 totalGoals:['low','middle','high'],
 shotMargin:['negative','balanced','positive'],
 totalShots:['low','middle','high']
};
function classify(g,team){
 const a=g.sides[team],b=g.sides[g.teams.find(t=>t!==team)];
 const gm=b.goals-a.goals,sm=b.shots-a.shots,tg=a.goals+b.goals,ts=a.shots+b.shots;
 return {goalMargin:gm<=-2?'negative':gm>=2?'positive':'close',totalGoals:tg<=4?'low':tg>=7?'high':'middle',shotMargin:sm<=-10?'negative':sm>=10?'positive':'balanced',totalShots:ts<=50?'low':ts>=70?'high':'middle'};
}
function gamesFromRows(rows){
 const groups=new Map();
 for(const r of rows){const a=groups.get(r.gameId)||[];a.push(r);groups.set(r.gameId,a);}
 const games=[];let rejected=0;
 for(const [id,rs] of groups){
  const date=rs[0].date,teams=[...new Set(rs.map(r=>r.team))].sort(),sides={};
  if(teams.length!==2||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||rs.some(r=>r.date!==date||r.opp!==teams.find(t=>t!==r.team))||new Set(rs.map(r=>r.playerKey)).size!==rs.length){rejected++;continue;}
  for(const t of teams){
   const a=rs.filter(r=>r.team===t&&r.role==='GOALIE');
   if(a.filter(r=>r.goalieRole==='STARTER').length!==1||a.some(r=>!['STARTER','RELIEVER'].includes(r.goalieRole)||!Number.isInteger(r.seconds)||r.seconds<=0||!['shotsAgainst','goalsAgainst','saves'].every(k=>Number.isInteger(r.stats?.[k])&&r.stats[k]>=0)||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst))continue;
   const seconds=a.reduce((s,r)=>s+r.seconds,0);if(seconds<3300||seconds>3900)continue;
   sides[t]={shots:a.reduce((s,r)=>s+r.stats.shotsAgainst,0),goals:a.reduce((s,r)=>s+r.stats.goalsAgainst,0)};
  }
  if(teams.some(t=>!sides[t])){rejected++;continue;}
  games.push({id,date,teams,sides});
 }
 return {games:games.sort((a,b)=>a.date.localeCompare(b.date)||String(a.id).localeCompare(String(b.id))),rejected};
}
function audit(rows){
 const {games,rejected}=gamesFromRows(rows),past=[],results={};
 for(const [axis,levels] of Object.entries(axes))results[axis]={eligible:0,teamCases:0,directCases:0,models:{}};
 function score(bucket,name,levels,sample,actual){
  const p=levels.map(l=>(sample.filter(v=>v===l).length+1)/(sample.length+levels.length));
  const m=bucket.models[name]??={n:0,brierSum:0,logLossSum:0,bins:Array.from({length:5},()=>({n:0,predicted:0,observed:0}))};
  m.n++;m.brierSum+=p.reduce((s,v,i)=>s+(v-Number(levels[i]===actual))**2,0);m.logLossSum-=Math.log(p[levels.indexOf(actual)]);
  p.forEach((v,i)=>{const b=m.bins[Math.min(4,Math.floor(v*5))];b.n++;b.predicted+=v;b.observed+=Number(levels[i]===actual);});
 }
 for(let i=0;i<games.length;){
  let j=i+1;while(j<games.length&&games[j].date===games[i].date)j++;
  for(const g of games.slice(i,j)){
   // One deterministic perspective per game; never count both sides as independent outcomes.
   const team=g.teams[0],opp=g.teams[1],actual=classify(g,team);
   const league=past.map(x=>classify(x,x.teams[0]));
   const own=past.filter(x=>x.teams.includes(team)).slice(-40).map(x=>classify(x,team));
   const direct=past.filter(x=>x.teams.includes(team)&&x.teams.includes(opp)).slice(-40).map(x=>classify(x,team));
   for(const [axis,levels] of Object.entries(axes)){
    const b=results[axis];if(league.length<10)continue;b.eligible++;
    if(own.length>=10){b.teamCases++;score(b,'team',levels,own.map(x=>x[axis]),actual[axis]);score(b,'leagueMatchedTeam',levels,league.map(x=>x[axis]),actual[axis]);}
    if(direct.length>=10&&own.length>=10){b.directCases++;score(b,'direct',levels,direct.map(x=>x[axis]),actual[axis]);score(b,'teamMatchedDirect',levels,own.map(x=>x[axis]),actual[axis]);}
   }
  }
  past.push(...games.slice(i,j));i=j;
 }
 for(const b of Object.values(results))for(const m of Object.values(b.models)){m.brier=m.brierSum/m.n;m.logLoss=m.logLossSum/m.n;for(const bin of m.bins){bin.meanPrediction=bin.n?bin.predicted/bin.n:null;bin.observedRate=bin.n?bin.observed/bin.n:null;}}
 return {status:'EXPLORATORY_SCENARIO_CALIBRATION',games:games.length,rejected,results,productionEnabled:false,calibrated:false,predictiveProbability:null,limitations:['Goalie-facing proxies, not verified final scores.','Observed cached games only; no season completeness or independent holdout established.','One lexicographically selected team perspective per game.','Laplace smoothing and minimum 10 prior games are experimental.','Team model is a separate experiment, not validation of player-specific Phase 5 frequencies.']};
}
module.exports={audit,gamesFromRows};
