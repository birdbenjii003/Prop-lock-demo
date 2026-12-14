'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
// Fit opponent similarities on earlier peer data; assess target history only on later dates.
function similarOpponents(own,rows,{role,stat,line,opponent,asOf,playerKey,position,goalieRole=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedSimilarity:false};
 const empty=status=>({...base,status,fitCutoff:null,targetProfile:null,similarTeams:[],matched:null,other:null,direct:null});
 if(!opponent)return empty('OPPONENT_REQUIRED');
 if(!fields[role]?.includes(stat)||!/^\d{4}-\d{2}-\d{2}$/.test(asOf))return empty('INVALID_INPUT');
 if(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 const key=r=>r.playerKey+':'+r.gameId;
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf);
 if(new Set(relevant.map(key)).size!==relevant.length)return empty('HISTORY_CONFLICT');
 const sameRole=r=>role==='SKATER'?r.position===position:r.goalieRole===goalieRole;
 const peers=relevant.filter(r=>r.playerKey!==playerKey&&sameRole(r));
 const dates=[...new Set(peers.map(r=>r.date))].sort();
 if(dates.length<10)return empty('INSUFFICIENT_PEER_DATES');
 const fitCutoff=dates[Math.floor(dates.length*.6)];
 const fit=peers.filter(r=>r.date<fitCutoff);
 const grouped=new Map();
 for(const r of fit){const a=grouped.get(r.opp)??[];a.push(r);grouped.set(r.opp,a);}
 const profiles=new Map();
 for(const [team,a] of grouped){
  const games=new Set(a.map(r=>r.gameId)).size,players=new Set(a.map(r=>r.playerKey)).size,seconds=a.reduce((s,r)=>s+r.seconds,0);
  if(a.length<15||games<5||players<5||seconds<=0)continue;
  const total=a.reduce((s,r)=>s+r.stats[stat],0),shots=a.reduce((s,r)=>s+r.stats[role==='SKATER'?'shots':'shotsAgainst'],0);
  profiles.set(team,{team,appearances:a.length,games,players,mean:total/a.length,per60:total*3600/seconds,minutes:seconds/60/a.length,shotRate:shots*3600/seconds});
 }
 const targetProfile=profiles.get(opponent);
 if(!targetProfile)return {...empty('INSUFFICIENT_OPPONENT_PROFILE'),fitCutoff};
 // Avoid counting the same shot-rate feature twice for shot props.
 const metrics=['per60','minutes',...(stat===(role==='SKATER'?'shots':'shotsAgainst')?[]:['shotRate'])];
 const limits={per60:Math.max(.5,targetProfile.per60*.3),minutes:Math.max(2,targetProfile.minutes*.25),shotRate:Math.max(2,targetProfile.shotRate*.3)};
 const similarTeams=[];
 for(const [team,p] of profiles){
  if(team===opponent)continue;
  const distances=Object.fromEntries(metrics.map(k=>[k,Math.abs(p[k]-targetProfile[k])/limits[k]]));
  if(metrics.some(k=>!Number.isFinite(distances[k])||distances[k]>1))continue;
  similarTeams.push({...p,distances,distance:metrics.reduce((s,k)=>s+distances[k],0)/metrics.length});
 }
 similarTeams.sort((a,b)=>a.distance-b.distance||a.team.localeCompare(b.team));
 const set=new Set(similarTeams.map(r=>r.team));
 const history=own.filter(r=>r.playerKey===playerKey&&r.role===role&&sameRole(r)&&r.date>=fitCutoff&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 if(new Set(history.map(key)).size!==history.length)return empty('HISTORY_CONFLICT');
 // Current observed team cohort only; don't blend old-team appearances.
 const last=history.at(-1);let start=history.length-1;
 while(start>0&&history[start-1].team===last.team)start--;
 const current=last?history.slice(start):[];
 function sample(a){const values=a.map(r=>r.stats[stat]),games=new Set(a.map(r=>r.gameId)).size,teams=new Set(a.map(r=>r.opp)).size,ready=games>=5;
  return {appearances:a.length,games,teams,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ready?describe(values):null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 const matched=sample(current.filter(r=>set.has(r.opp))),direct=sample(current.filter(r=>r.opp===opponent)),other=sample(current.filter(r=>profiles.has(r.opp)&&r.opp!==opponent&&!set.has(r.opp)));
 return {...base,status:matched.production?'DESCRIPTIVE_SIMILAR_OPPONENT_HISTORY':similarTeams.length?'LIMITED_SIMILAR_OPPONENT_HISTORY':'NO_SIMILAR_OPPONENTS',fitCutoff,targetProfile,similarTeams,matched,other,direct,unclassifiedAppearances:current.filter(r=>!profiles.has(r.opp)).length,metrics,limits,limitations:['Similarity uses earlier peer box-score data only, excluding target player.','Evaluation uses later target-player appearances, not an independent future forecast.','Profiles are historical and not adjusted for schedule quality; tolerances provisional.','Only opponents with adequate fit data can be classified.','Similar opponent history does not replace direct opponent evidence.']};
}
module.exports={similarOpponents};
