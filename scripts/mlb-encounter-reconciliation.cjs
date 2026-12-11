'use strict';
const hitBases={single:1,double:2,triple:3,home_run:4};
const ab=new Set(['single','double','triple','home_run','field_out','force_out','grounded_into_double_play','field_error','fielders_choice','fielders_choice_out','strikeout','strikeout_double_play','double_play','triple_play','other_out']);
const nonAb=new Set(['walk','intent_walk','hit_by_pitch','sac_fly','sac_bunt','sac_fly_double_play','sac_bunt_double_play','catcher_interf']);
const runningOnly=new Set(['caught_stealing_2b','pickoff_caught_stealing_2b','pickoff_1b']);
function reconcile(rows,encounters){
 const results=[];
 for(const r of rows.filter(r=>r.role==='BATTER')){
  const plays=encounters.filter(e=>String(e.gameId)===r.gameId&&e.date===r.date&&e.batterId===r.playerId&&String(e.battingTeam)===r.team&&String(e.pitchingTeam)===r.opp);
  const counts={plateAppearances:0,atBats:0,hits:0,totalBases:0,homeRuns:0,walks:0,strikeouts:0},unknown={},indices=new Set();let duplicate=false;
  for(const e of plays){
   if(indices.has(e.index)){duplicate=true;continue;}indices.add(e.index);
   const t=e.eventType;
   if(runningOnly.has(t))continue;
   if(!ab.has(t)&&!nonAb.has(t)){unknown[t]=(unknown[t]||0)+1;continue;}
   counts.plateAppearances++;
   if(ab.has(t))counts.atBats++;
   if(Object.hasOwn(hitBases,t)){counts.hits++;counts.totalBases+=hitBases[t];}
   if(t==='home_run')counts.homeRuns++;
   if(t==='walk'||t==='intent_walk')counts.walks++;
   if(t==='strikeout'||t==='strikeout_double_play')counts.strikeouts++;
  }
  const mismatches=Object.keys(counts).filter(k=>counts[k]!==r.stats[k]).map(k=>({field:k,observed:counts[k],official:r.stats[k]}));
  const status=!duplicate&&!Object.keys(unknown).length&&!mismatches.length&&plays.length>0?'COUNTS_RECONCILED':'WITHHELD';
  results.push({gameId:r.gameId,playerKey:r.playerKey,team:r.team,status,counts,unknown,mismatches,duplicate});
 }
 return results;
}
function handRates(rows,encounters){
 const reconciled=reconcile(rows,encounters),groups={L:[],R:[]};let excluded=0,unknownHands=0;
 for(const r of rows.filter(r=>r.role==='BATTER')){
  const result=reconciled.find(x=>x.gameId===r.gameId&&x.playerKey===r.playerKey&&x.team===r.team);
  if(result?.status!=='COUNTS_RECONCILED'){excluded++;continue;}
  for(const e of encounters.filter(e=>String(e.gameId)===r.gameId&&e.date===r.date&&e.batterId===r.playerId&&String(e.battingTeam)===r.team&&String(e.pitchingTeam)===r.opp)){
   if(!ab.has(e.eventType)&&!nonAb.has(e.eventType))continue;
   if(!['L','R'].includes(e.pitchHand)){unknownHands++;continue;}
   groups[e.pitchHand].push(e);
  }
 }
 return {excludedGames:excluded,unknownHands,scope:'RECONCILED_BATTING_OUTCOMES_BY_RECORDED_PITCHER_HAND',splits:Object.fromEntries(Object.entries(groups).map(([h,a])=>{
  const atBats=a.filter(e=>ab.has(e.eventType)).length,hits=a.filter(e=>Object.hasOwn(hitBases,e.eventType)).length,games=new Set(a.map(e=>e.gameId)).size;
  const enough=atBats>=20&&games>=5;
  return [h,{plateAppearances:a.length,atBats,hits,games,status:enough?'OBSERVED_RATE':'INSUFFICIENT_SAMPLE',battingAverage:enough?hits/atBats:null}];
 }))};
}
module.exports={reconcile,handRates};
