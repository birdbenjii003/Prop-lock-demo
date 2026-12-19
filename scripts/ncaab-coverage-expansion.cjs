'use strict';
const assert=require('node:assert/strict');
const order=(a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id);
function expandCoverage(games,base,limit=512){
 const sorted=[...games].sort(order),byTeam=new Map(),byId=new Map(),selected=new Map(base.games.map(g=>[g.id,g]));
 assert.ok(Number.isInteger(limit)&&limit>=selected.size);
 for(const g of sorted){assert.ok(!byId.has(g.id));byId.set(g.id,g);for(const team of [g.home,g.away]){const a=byTeam.get(team)??[];a.push(g);byTeam.set(team,a);}}
 assert.ok([...selected.keys()].every(id=>byId.has(id)));
 const prior=(team,date)=>(byTeam.get(team)??[]).filter(g=>g.date<date),other=(g,t)=>g.home===t?g.away:g.home;
 const packages=[];
 for(const target of base.games)for(const team of [target.home,target.away]){
  const own=prior(team,target.date).filter(g=>selected.has(g.id));if(own.length<5)continue;
  const opponent=other(target,team);
  const exposures=prior(opponent,target.date).map(g=>({g,peerTeam:other(g,opponent)})).map(x=>({...x,baseline:prior(x.peerTeam,x.g.date).slice(-5)})).filter(x=>x.baseline.length===5).slice(-10);
  if(exposures.length<5)continue;
  const bundle=new Map(exposures.flatMap(x=>[x.g,...x.baseline]).map(g=>[g.id,g]));
  packages.push({target,team,opponent,exposures,bundle});
 }
 const linked=[],usedOpponents=new Set();
 while(linked.length<12){
  const eligible=packages.filter(p=>!usedOpponents.has(p.opponent)).map(p=>({...p,cost:[...p.bundle.keys()].filter(id=>!selected.has(id)).length,gain:p.exposures.filter(x=>!selected.has(x.g.id)||x.baseline.some(g=>!selected.has(g.id))).length})).filter(p=>p.cost>0&&p.gain>0&&selected.size+p.cost<=limit);
  eligible.sort((a,b)=>b.gain/a.cost-a.gain/b.cost||b.exposures.length-a.exposures.length||a.cost-b.cost||b.target.date.localeCompare(a.target.date)||a.team.localeCompare(b.team)||a.target.id.localeCompare(b.target.id));
  const p=eligible[0];if(!p)break;
  for(const [id,g] of p.bundle)selected.set(id,g);
  linked.push({gameId:p.target.id,date:p.target.date,team:p.team,opponent:p.opponent,exposureGames:p.exposures.map(x=>({gameId:x.g.id,date:x.g.date,peerTeam:x.peerTeam,baselineGames:x.baseline.map(g=>g.id)})),added:p.cost});usedOpponents.add(p.opponent);
 }
 const counts=new Map();for(const g of selected.values())for(const t of [g.home,g.away])counts.set(t,(counts.get(t)??0)+1);
 const depthScore=t=>{const n=counts.get(t)??0;return n>=3&&n<10?4:n>=1&&n<3?2:n>=10?1:0;};
 while(selected.size<limit){
  const g=sorted.filter(g=>!selected.has(g.id)).sort((a,b)=>depthScore(b.home)+depthScore(b.away)-depthScore(a.home)-depthScore(a.away)||order(a,b))[0];if(!g)break;
  selected.set(g.id,g);for(const t of [g.home,g.away])counts.set(t,(counts.get(t)??0)+1);
 }
 return {games:[...selected.values()].sort(order),anchors:base.anchors,contexts:[...(base.contexts??[]),...linked],denseContexts:base.denseContexts,coverageContexts:linked.length,baseGames:base.games.length,addedGames:selected.size-base.games.length};
}
module.exports={expandCoverage};
