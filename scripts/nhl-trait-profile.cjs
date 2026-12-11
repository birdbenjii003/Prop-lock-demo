'use strict';
const sum=(a,f)=>a.reduce((s,r)=>s+f(r),0);
function profile(a,role){
 const seconds=sum(a,r=>r.seconds),shots=sum(a,r=>r.stats[role==='SKATER'?'shots':'shotsAgainst']);
 const known=a.filter(r=>Number.isInteger(r.powerPlaySeconds)&&r.powerPlaySeconds>=0&&r.powerPlaySeconds<=r.seconds);
 return {games:a.length,shotsPer60:a.length>=5&&seconds>0?shots*3600/seconds:null,efficiency:a.length>=5&&shots>=(role==='SKATER'?20:50)?sum(a,r=>r.stats[role==='SKATER'?'goals':'saves'])/shots:null,powerPlayShare:role==='SKATER'&&known.length>=5?sum(known,r=>r.powerPlaySeconds)/sum(known,r=>r.seconds):null};
}
function compare(a,b,role){
 const x=profile(a,role),y=profile(b,role);
 const limits={shotsPer60:Math.max(2,(x.shotsPer60??0)*.3),efficiency:role==='SKATER'?.05:.04,powerPlayShare:.1};
 const metrics=Object.keys(limits).filter(k=>x[k]!==null&&y[k]!==null);
 const mismatches=metrics.filter(k=>Math.abs(x[k]-y[k])>limits[k]);
 return {compatible:metrics.includes('shotsPer60')&&!mismatches.length,metrics,mismatches};
}
function opponentEvidence(rows,{role,position,opponent,stat,line,asOf,playerKey,goalieRole}){
 const a=rows.filter(r=>r.date<asOf&&r.opp===opponent&&r.role===role&&r.playerKey!==playerKey&&(role==='SKATER'?r.position===position:r.goalieRole===goalieRole));
 const games=new Set(a.map(r=>r.gameId)).size,players=new Set(a.map(r=>r.playerKey)).size;
 const enough=Boolean(opponent)&&(role==='SKATER'?['C','L','R','D'].includes(position):['STARTER','RELIEVER'].includes(goalieRole))&&games>=5&&players>=5&&a.length>=15;
 return {status:enough?'OBSERVED_OPPONENT_POSITION_SAMPLE':'INSUFFICIENT_SAMPLE',appearances:a.length,games,players,average:enough?sum(a,r=>r.stats[stat])/a.length:null,above:enough?a.filter(r=>r.stats[stat]>line).length:null,below:enough?a.filter(r=>r.stats[stat]<line).length:null,equal:enough?a.filter(r=>r.stats[stat]===line).length:null,adjustment:null};
}
module.exports={profile,compare,opponentEvidence};
