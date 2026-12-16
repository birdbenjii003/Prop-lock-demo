'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const z=v=>v===0?0:v;
const order=(a,b)=>a.date.localeCompare(b.date)||String(a.gameId).localeCompare(String(b.gameId));
const sameRole=(a,b)=>['team','position','goalieRole','role'].every(k=>a[k]===b[k]);
function profile(a,stat){
 const sec=a.reduce((s,r)=>s+r.seconds,0),total=a.reduce((s,r)=>s+r.stats[stat],0);
 return {minutes:sec/60/a.length,rate:total*3600/sec,production:total/a.length};
}
function window(a,end,reference){
 const prior=a.slice(0,end).filter(r=>r.date<reference.date);
 let i=prior.length;
 while(i>0&&sameRole(prior[i-1],reference)&&prior.length-i<10)i--;
 return prior.slice(i);
}
function opponentAdjustment(own,peers,{role,stat,opponent=null,asOf,goalieRole=null}={}){
 const base={version:'nhl-deep-dive-opponent-adjustment-v1',productionEnabled:false,projection:null,independentEvidence:false};
 const empty=status=>({...base,status,baseline:null,direct:null,peer:null,experimentalReference:null});
 if(!fields[role]?.includes(stat)||typeof asOf!=='string'||!Array.isArray(own)||!(peers instanceof Map))return empty('INVALID_INPUT');
 if(opponent==null)return empty('OPPONENT_UNAVAILABLE');
 if(role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))return empty('GOALIE_ROLE_REQUIRED');
 const a=own.filter(r=>r.date<asOf&&r.role===role).sort(order),last=a.at(-1);
 if(!last||String(last.team)===String(opponent)||role==='SKATER'&&!['C','L','R','D'].includes(last.position)||role==='GOALIE'&&last.goalieRole!==goalieRole)return empty('ROLE_OR_OPPONENT_UNAVAILABLE');
 let start=a.length-1;while(start>0&&sameRole(a[start-1],last))start--;
 const recent=a.slice(start).slice(-10);
 if(recent.length<5)return empty('INSUFFICIENT_PLAYER_BASELINE');
 const baseline=profile(recent,stat);
 const eligible=(r)=>r.role===role&&r.position===last.position&&(role!=='GOALIE'||r.goalieRole===goalieRole)&&String(r.opp)===String(opponent);
 const compare=(g,p)=>{const m=g.seconds/60,v=g.stats[stat],rate=v*3600/g.seconds;return {gameId:g.gameId,playerKey:g.playerKey,minutesDelta:z(m-p.minutes),rateDelta:z(rate-p.rate),productionDelta:z(v-p.production),workloadContribution:z((m-p.minutes)*(rate+p.rate)/120),rateContribution:z((rate-p.rate)*(m+p.minutes)/120)};};
 const direct=[];
 for(let i=start;i<a.length;i++){
  const g=a[i];if(!eligible(g))continue;
  const prior=window(a,i,g);if(prior.length>=5)direct.push(compare(g,profile(prior,stat)));
 }
 const matched=[];
 for(const [key,list] of peers){
  if(key===last.playerKey)continue;
  const b=list.filter(r=>r.date<asOf&&r.role===role).sort(order);
  for(let i=5;i<b.length;i++){
   const g=b[i];if(g.playerKey!==key||!eligible(g))continue;
   const prior=window(b,i,g);if(prior.length<5)continue;
   const p=profile(prior,stat);
   if(Math.abs(p.minutes-baseline.minutes)>Math.max(2,baseline.minutes*.25)||Math.abs(p.rate-baseline.rate)>Math.max(.5,baseline.rate*.3))continue;
   matched.push(compare(g,p));
  }
 }
 function summarize(items,isPeer){
  const players=new Set(items.map(x=>x.playerKey)).size,games=new Set(items.map(x=>x.gameId)).size;
  const ready=isPeer?items.length>=15&&players>=5&&games>=5:items.length>=5&&games>=5;
  // Equal player weighting prevents frequent contributors from dominating the peer contrast.
  const grouped=new Map();for(const x of items){const list=grouped.get(x.playerKey)??[];list.push(x);grouped.set(x.playerKey,list);}
  const metrics=['minutesDelta','rateDelta','productionDelta','workloadContribution','rateContribution'];
  const delta=ready?Object.fromEntries(metrics.map(k=>[k,z(mean([...grouped.values()].map(list=>mean(list.map(x=>x[k])))))])):null;
  return {status:ready?'OBSERVED_CONTRAST':'INSUFFICIENT_SAMPLE',appearances:items.length,players,games,delta,weighting:'EQUAL_PLAYER'};
 }
 const d=summarize(direct,false),p=summarize(matched,true);
 return {...base,status:d.delta||p.delta?'DESCRIPTIVE_OPPONENT_EVIDENCE':'INSUFFICIENT_OPPONENT_EVIDENCE',baseline:{games:recent.length,...baseline},direct:d,peer:p,experimentalReference:null,limitations:['Each comparison uses only earlier same-role appearances of the observed player.','Peer matching uses target current workload and production rate, not verified tactical assignments.','Peer and direct contrasts are separate, overlapping historical evidence, not independent or causal.','Thresholds are provisional; no predictive adjustment is approved.']};
}
module.exports={opponentAdjustment};
