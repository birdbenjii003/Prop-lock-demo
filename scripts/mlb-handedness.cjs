'use strict';
function starterHandSplits(rows,{playerKey,stat,line,asOf}){
 const starters=new Map();
 for(const r of rows){
  if(r?.role!=='PITCHER'||r.pitchingRole!=='STARTER'||r.date>=asOf)continue;
  const key=JSON.stringify([r.gameId,r.date,r.team,r.opp]);
  const list=starters.get(key)||[];list.push(r);starters.set(key,list);
 }
 const groups={L:[],R:[]};let unknown=0;
 for(const r of rows){
  if(r?.role!=='BATTER'||r.playerKey!==playerKey||r.date>=asOf)continue;
  const match=starters.get(JSON.stringify([r.gameId,r.date,r.opp,r.team]))||[];
  const hand=match.length===1?match[0].throwsHand:null;
  const value=stat==='hitsRunsRbi'?r.stats.hits+r.stats.runs+r.stats.rbi:r.stats[stat];
  if(!['L','R'].includes(hand)||!Number.isFinite(value)||value<0){unknown++;continue;}
  groups[hand].push(value);
 }
 const splits=Object.fromEntries(Object.entries(groups).map(([hand,a])=>[hand,{games:a.length,status:a.length>=5?'OBSERVED_STARTER_HAND_SPLIT':'INSUFFICIENT_SAMPLE',average:a.length>=5?a.reduce((n,v)=>n+v,0)/a.length:null,above:a.filter(v=>v>line).length,below:a.filter(v=>v<line).length,equal:a.filter(v=>v===line).length}]));
 return {splits,unknown,scope:'WHOLE_GAME_BY_OPPOSING_STARTER_HAND',limitations:['This is whole-game production classified by the opposing starting pitcher hand, not plate-appearance-level splits.','Relief pitcher handedness and actual batter-pitcher encounters are not established.']};
}
module.exports={starterHandSplits};
