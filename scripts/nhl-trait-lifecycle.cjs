'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const day=r=>weekdays[new Date(r.date+'T00:00:00Z').getUTCDay()];
const weekend=r=>['Saturday','Sunday'].includes(day(r))?'weekend':'weekday';
const venue=r=>['home','away'].includes(r.venueSide)?r.venueSide:null;
function lifecycle(own,rows,{role,stat,asOf,playerKey,opponent,position,goalieRole=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false};
 const empty=status=>({...base,status,player:null,ownTeam:null,opponent:null});
 if(!fields[role]?.includes(stat)||!validDate(asOf))return empty('INVALID_INPUT');
 if(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 const key=r=>r.playerKey+':'+r.gameId;
 const unique=a=>new Set(a.map(key)).size===a.length&&a.every(r=>validDate(r.date)&&Number.isFinite(r.stats?.[stat])&&r.stats[stat]>=0);
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf);
 const history=own.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 if(!unique(relevant)||!unique(history))return empty('HISTORY_CONFLICT');
 const same=r=>role==='SKATER'?r.position===position:r.goalieRole===goalieRole;
 const last=history.at(-1);let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const current=last&&same(last)?history.slice(start):[],peers=relevant.filter(r=>r.playerKey!==playerKey&&same(r));
 const axes=[{id:'weekday',levels:weekdays,value:day},{id:'weekend',levels:['weekday','weekend'],value:weekend},{id:'venue_side',levels:['home','away'],value:venue}];
 const candidates=axes.flatMap(a=>a.levels.map(level=>({id:a.id+':'+level,known:r=>a.value(r)!==null,match:r=>a.value(r)===level})));
 for(const w of ['weekday','weekend'])for(const v of ['home','away'])candidates.push({id:'weekend:'+w+'|venue_side:'+v,known:r=>venue(r)!==null,match:r=>weekend(r)===w&&venue(r)===v});
 function analyze(a,scope){
  const dates=[...new Set(a.map(r=>r.date))].sort(),cutoff=dates.length>=2?dates[Math.floor(dates.length/2)]:null;
  const old=cutoff?a.filter(r=>r.date<cutoff):[],recent=cutoff?a.filter(r=>r.date>=cutoff):[];
  const sample=b=>{const appearances=b.length,games=new Set(b.map(r=>r.gameId)).size,players=new Set(b.map(r=>r.playerKey)).size,ready=scope==='PLAYER'?games>=5:appearances>=15&&games>=5&&players>=5;return {appearances,games,players,mean:ready?b.reduce((s,r)=>s+r.stats[stat],0)/appearances:null};};
  function contrast(b,c){
   const known=b.filter(c.known),matched=sample(known.filter(c.match)),other=sample(known.filter(r=>!c.match(r)));
   return {matched,other,unknownAppearances:b.length-known.length,delta:matched.mean!==null&&other.mean!==null?matched.mean-other.mean:null};
  }
  const traits=candidates.map(c=>{
   const earlier=contrast(old,c),later=contrast(recent,c);
   let classification='UNCONFIRMED',threshold=null,change=null;
   if(earlier.delta!==null&&later.delta!==null){
    threshold=Math.max(.25,.1*(earlier.other.mean+later.other.mean)/2);
    change=later.delta-earlier.delta;
    const sign=v=>v>threshold?1:v< -threshold?-1:0;
    const x=sign(earlier.delta),y=sign(later.delta);
    classification=x===0&&y===0?'NO_MATERIAL_PATTERN':x===0?'EMERGING':y===0?'NO_LONGER_OBSERVED':x!==y?'REVERSING':Math.abs(later.delta)-Math.abs(earlier.delta)>threshold?'STRENGTHENING':Math.abs(earlier.delta)-Math.abs(later.delta)>threshold?'WEAKENING':'PERSISTENT';
   }
   return {id:c.id,earlier,later,change,threshold,classification,dependencyGroup:scope+':SHARED_APPEARANCES'};
  });
  return {scope,appearances:a.length,cutoff,earlierDates:dates.filter(d=>cutoff&&d<cutoff).length,laterDates:dates.filter(d=>cutoff&&d>=cutoff).length,traits};
 }
 return {...base,status:'EXPLORATORY_TRAIT_LIFECYCLE',player:analyze(current,'PLAYER'),ownTeam:last?analyze(peers.filter(r=>r.team===last.team),'OWN_TEAM_ROLE'):null,opponent:opponent?analyze(peers.filter(r=>r.opp===opponent),'OPPONENT_ALLOWED_ROLE'):null,limitations:['Chronological nonoverlapping halves of observed dates, not equal calendar periods.','Both matched and comparison groups must qualify in both windows; sparse evidence remains unconfirmed.','Materiality threshold is provisional, not a significance test.','Only weekday, weekend, venue and weekend-venue combinations currently monitored.','Historical changes do not establish expiration, causation or future reliability.']};
}
module.exports={lifecycle};
