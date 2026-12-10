'use strict';
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const value=(r,stat)=>stat==='hitsRunsRbi'?r.stats.hits+r.stats.runs+r.stats.rbi:r.stats[stat];
const exp=r=>r.stats[r.role==='BATTER'?'plateAppearances':'battersFaced'];
function summarize(rows,stat,line,min=5){
 const eligible=rows.length>=min;
 return {status:eligible?'OBSERVED_SPLIT':'INSUFFICIENT_SAMPLE',games:rows.length,average:eligible?mean(rows.map(r=>value(r,stat))):null,averageOpportunity:eligible?mean(rows.map(exp)):null,above:rows.filter(r=>value(r,stat)>line).length,below:rows.filter(r=>value(r,stat)<line).length,equal:rows.filter(r=>value(r,stat)===line).length};
}
function context(rows,{playerKey,role,stat,line,asOf,opponent}){
 const prior=rows.filter(r=>r.role===role&&r.date<asOf);
 const own=prior.filter(r=>r.playerKey===playerKey);
 const splits={home:summarize(own.filter(r=>r.venueSide==='home'),stat,line),away:summarize(own.filter(r=>r.venueSide==='away'),stat,line)};
 if(role==='PITCHER'){splits.starter=summarize(own.filter(r=>r.pitchingRole==='STARTER'),stat,line);splits.reliever=summarize(own.filter(r=>r.pitchingRole==='RELIEVER'),stat,line);}
 const candidates=prior.filter(r=>r.opp===opponent&&r.playerKey!==playerKey);
 const groups=role==='PITCHER'?['STARTER','RELIEVER']:[null];
 const opponentSamples=groups.map(pitchingRole=>{
  const a=candidates.filter(r=>pitchingRole===null||r.pitchingRole===pitchingRole);
  const players=new Set(a.map(r=>r.playerKey)).size,uniqueGames=new Set(a.map(r=>r.gameId)).size;
  const enough=a.length>=15&&players>=5&&uniqueGames>=5;
  const sample=summarize(a,stat,line,15);
  return {pitchingRole,players,uniqueGames,...sample,status:enough?'OBSERVED_OPPONENT_SAMPLE':'INSUFFICIENT_SAMPLE',average:enough?sample.average:null,averageOpportunity:enough?sample.averageOpportunity:null};
 });
 return {splits,opponentSamples,unknownVenue:own.filter(r=>!['home','away'].includes(r.venueSide)).length,unknownPitchingRole:role==='PITCHER'?own.filter(r=>!['STARTER','RELIEVER'].includes(r.pitchingRole)).length:null,limitations:['Home/away splits are not park factors.','Opponent samples are unadjusted observed production, not comparable-player cohorts or causal effects.','Game-level starter labels do not establish future starting assignments.','Handedness, pitch types, confirmed lineup and weather are unavailable.']};
}
module.exports={context};
