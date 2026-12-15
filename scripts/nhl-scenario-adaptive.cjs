'use strict';
const {gamesFromRows}=require('./nhl-scenario-calibration.cjs');
const axes={goalMargin:['negative','close','positive'],totalGoals:['low','middle','high'],shotMargin:['negative','balanced','positive'],totalShots:['low','middle','high']};
function classify(g,t){
 const a=g.sides[t],b=g.sides[g.teams.find(x=>x!==t)],gm=b.goals-a.goals,sm=b.shots-a.shots,tg=a.goals+b.goals,ts=a.shots+b.shots;
 return {goalMargin:gm<=-2?'negative':gm>=2?'positive':'close',totalGoals:tg<=4?'low':tg>=7?'high':'middle',shotMargin:sm<=-10?'negative':sm>=10?'positive':'balanced',totalShots:ts<=50?'low':ts>=70?'high':'middle'};
}
const distribution=(sample,levels)=>levels.map(l=>(1+sample.filter(x=>x===l).length)/(sample.length+levels.length));
const mix=(a,b,w)=>a.map((v,i)=>(1-w)*v+w*b[i]);
const loss=(p,i)=>({brier:p.reduce((s,v,j)=>s+(v-Number(i===j))**2,0),logLoss:-Math.log(p[i])});
function audit(rows){
 const {games,rejected}=gamesFromRows(rows),past=[],results={},learning={};
 for(const axis of Object.keys(axes)){results[axis]={cases:0,leagueFallback:0,models:{},selected:{}};learning[axis]={};}
 const names=['league','teamShrink','recentShrink','opponentBlend'];
 for(let i=0;i<games.length;){
  let j=i+1;while(j<games.length&&games[j].date===games[i].date)j++;
  const updates=[];
  for(const g of games.slice(i,j)){
   if(past.length<10)continue;
   const [team,opp]=g.teams,actual=classify(g,team);
   const league=past.map(x=>classify(x,x.teams[0]));
   const own=past.filter(x=>x.teams.includes(team)).slice(-40).map(x=>classify(x,team));
   const opposing=past.filter(x=>x.teams.includes(opp)).slice(-40).map(x=>classify(x,x.teams.find(t=>t!==opp)));
   for(const [axis,levels] of Object.entries(axes)){
    const b=results[axis],l=learning[axis],base=distribution(league.map(x=>x[axis]),levels);
    const teamP=mix(base,distribution(own.map(x=>x[axis]),levels),own.length>=5?own.length/(own.length+30):0);
    const recent=own.slice(-10);
    const recentP=mix(base,distribution(recent.map(x=>x[axis]),levels),recent.length>=5?recent.length/(recent.length+30):0);
    const oppP=mix(teamP,distribution(opposing.map(x=>x[axis]),levels),opposing.length>=5?0.5*opposing.length/(opposing.length+30):0);
    const candidates={league:base,teamShrink:teamP,recentShrink:recentP,opponentBlend:oppP};
    // Select only using prior dates and require improvement on both scores.
    const eligible=names.slice(1).filter(n=>l[n]?.n>=30&&l[n].brier<l.league.brier&&l[n].logLoss<l.league.logLoss);
    eligible.sort((a,b)=>l[a].logLoss-l[b].logLoss||a.localeCompare(b));
    const selected=eligible[0]||'league';
    b.cases++;b.leagueFallback+=Number(selected==='league');b.selected[selected]=(b.selected[selected]||0)+1;
    const k=levels.indexOf(actual[axis]);
    for(const [name,p] of Object.entries({...candidates,adaptive:candidates[selected]})){
     const s=loss(p,k),m=b.models[name]??={n:0,brierSum:0,logLossSum:0};
     m.n++;m.brierSum+=s.brier;m.logLossSum+=s.logLoss;
     if(name!=='adaptive')updates.push({axis,name,...s});
    }
   }
  }
  // Same-date outcomes cannot influence each other.
  for(const u of updates){const m=learning[u.axis][u.name]??={n:0,brier:0,logLoss:0};m.n++;m.brier+=u.brier;m.logLoss+=u.logLoss;}
  past.push(...games.slice(i,j));i=j;
 }
 for(const b of Object.values(results))for(const m of Object.values(b.models)){m.brier=m.brierSum/m.n;m.logLoss=m.logLossSum/m.n;}
 return {status:'EXPLORATORY_ADAPTIVE_SCENARIO_AUDIT',games:games.length,rejected,results,productionEnabled:false,predictiveProbability:null,calibrated:false,limitations:['Same historical cache reused; no independent holdout.','Goalie-facing game proxies, not verified final scores.','Team-level experiment, not player prop calibration.','Provisional shrinkage constant 30 and minimum 30 scored prior cases; no production promotion.']};
}
module.exports={audit};
