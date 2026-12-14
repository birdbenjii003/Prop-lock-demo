'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function environmentalTraits(own,rows,{role,stat,line,asOf,playerKey,opponent,position,goalieRole=null,requestedVenue=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false};
 const missing=['VERIFIED_ARENA_ID','TRAVEL_DISTANCE','TIME_ZONE_CHANGE','VERIFIED_TEAM_REST','ALTITUDE','WEATHER','INDOOR_OUTDOOR_METADATA'];
 const empty=status=>({...base,status,player:null,ownTeam:null,opponent:null,missing});
 if(!fields[role]?.includes(stat)||!validDate(asOf)||![null,'home','away'].includes(requestedVenue))return empty('INVALID_INPUT');
 if(role==='GOALIE'?!['STARTER','RELIEVER'].includes(goalieRole):!['C','L','R','D'].includes(position))return empty('ROLE_UNAVAILABLE');
 const sameRole=r=>role==='SKATER'?r.position===position:r.goalieRole===goalieRole;
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf);
 const key=r=>r.playerKey+':'+r.gameId;
 const valid=r=>validDate(r.date)&&Number.isFinite(r.stats?.[stat])&&r.stats[stat]>=0&&Number.isFinite(r.seconds)&&r.seconds>0;
 if(!relevant.every(valid)||new Set(relevant.map(key)).size!==relevant.length)return empty('HISTORY_CONFLICT');
 const history=own.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 if(!history.every(valid)||new Set(history.map(key)).size!==history.length)return empty('HISTORY_CONFLICT');
 const last=history.at(-1);let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const current=last&&sameRole(last)?history.slice(start):[];
 const peers=relevant.filter(r=>r.playerKey!==playerKey&&sameRole(r));
 function summarize(a,scope){
  const appearances=a.length,games=new Set(a.map(r=>r.gameId)).size,players=new Set(a.map(r=>r.playerKey)).size,ready=scope==='PLAYER'?games>=5:appearances>=15&&games>=5&&players>=5;
  const values=a.map(r=>r.stats[stat]),seconds=a.reduce((s,r)=>s+r.seconds,0);
  return {appearances,games,players,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ready?describe(values):null,minutes:ready?seconds/60/appearances:null,per60:ready?values.reduce((s,v)=>s+v,0)*3600/seconds:null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:values.filter(v=>v>line).length,below:values.filter(v=>v<line).length,push:values.filter(v=>v===line).length}:null};
 }
 function analyze(a,scope){
  const traits=[];
  function add(axis,level,known,matched,applies=null){
   const m=summarize(known.filter(matched),scope),o=summarize(known.filter(r=>!matched(r)),scope),ready=m.production!==null&&o.production!==null;
   const delta=ready?m.production.mean-o.production.mean:null;
   traits.push({axis,level,matched:m,other:o,unknownAppearances:a.length-known.length,delta,percentDifference:ready&&o.production.mean>0?delta/o.production.mean*100:null,per60Delta:ready?m.per60-o.per60:null,minutesDelta:ready?m.minutes-o.minutes:null,direction:!ready?'UNCONFIRMED':Math.abs(delta)<1e-9?'NEUTRAL':delta>0?'HIGHER':'LOWER',appliesToRequestedVenue:applies});
  }
  const venue=a.filter(r=>['home','away'].includes(r.venueSide));
  for(const side of ['home','away'])add('venue_side',side,venue,r=>r.venueSide===side,requestedVenue===null?null:requestedVenue===side);
  // Home club is a location proxy, not an authenticated arena identifier.
  const host=r=>r.venueSide==='home'?r.team:r.opp;
  for(const club of [...new Set(venue.map(host))].sort())add('host_club_proxy',club,venue,r=>host(r)===club);
  if(scope==='PLAYER'){
   const gaps=new Map();
   for(let i=1;i<a.length;i++){const days=(Date.parse(a[i].date)-Date.parse(a[i-1].date))/86400000;if(Number.isInteger(days)&&days>0)gaps.set(key(a[i]),days);}
   const known=a.filter(r=>gaps.has(key(r)));
   for(const [label,pred] of [['consecutive_day',d=>d===1],['two_day_gap',d=>d===2],['three_or_more_day_gap',d=>d>=3]])add('observed_appearance_gap',label,known,r=>pred(gaps.get(key(r))));
  }
  return {scope,appearances:a.length,traits};
 }
 return {...base,status:'EXPLORATORY_ENVIRONMENTAL_TRAITS',requestedVenue,player:analyze(current,'PLAYER'),ownTeam:last?analyze(peers.filter(r=>r.team===last.team),'OWN_TEAM_ROLE'):null,opponent:opponent?analyze(peers.filter(r=>r.opp===opponent),'OPPONENT_ALLOWED_ROLE'):null,missing,limitations:['Host club is a location proxy, not verified arena identity. Neutral-site games are not identified.','Opponent venue side describes the opposing player, not the opponent itself.','Appearance gaps are not team rest or travel; missed games may intervene.','Team scopes describe accepted same-role player appearances, not full team totals.','Unknown metadata is excluded from both contrast groups.','Requested venue is hypothetical user input, not authenticated live context.','No causal or independently validated predictive effects.']};
}
module.exports={environmentalTraits};
