'use strict';
const {fields}=require('./nhl-history-foundation.cjs');
const {describe}=require('./nhl-deep-dive-distribution.cjs');
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const weekdays=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const weekday=d=>weekdays[new Date(d+'T00:00:00Z').getUTCDay()];
const weekend=d=>['Saturday','Sunday'].includes(weekday(d))?'weekend':'weekday';
function combinedTraits(own,rows,{role,stat,line,asOf,playerKey,opponent,position,goalieRole=null,gameDate=null,requestedVenue=null}){
 const base={productionEnabled:false,adjustment:null,probability:null,independentEvidence:false,validatedPatterns:false};
 const empty=status=>({...base,status,player:null,ownTeam:null,opponent:null});
 if(!fields[role]?.includes(stat)||!validDate(asOf)||(gameDate!==null&&(!validDate(gameDate)||gameDate<asOf))||![null,'home','away'].includes(requestedVenue))return empty('INVALID_INPUT');
 if(role==='SKATER'?!['C','L','R','D'].includes(position):!['STARTER','RELIEVER'].includes(goalieRole))return empty('ROLE_UNAVAILABLE');
 const key=r=>r.playerKey+':'+r.gameId;
 const valid=r=>validDate(r.date)&&Number.isFinite(r.stats?.[stat])&&r.stats[stat]>=0;
 const unique=a=>new Set(a.map(key)).size===a.length&&a.every(valid);
 const relevant=rows.filter(r=>r.role===role&&r.date<asOf),history=own.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 if(!unique(relevant)||!unique(history))return empty('HISTORY_CONFLICT');
 const sameRole=r=>role==='SKATER'?r.position===position:r.goalieRole===goalieRole;
 const last=history.at(-1);let start=history.length-1;
 while(start>0&&history[start-1].team===last.team&&history[start-1].position===last.position&&history[start-1].goalieRole===last.goalieRole)start--;
 const current=last&&sameRole(last)?history.slice(start):[],peers=relevant.filter(r=>r.playerKey!==playerKey&&sameRole(r));
 const gaps=new Map();
 for(let i=1;i<current.length;i++){const d=(Date.parse(current[i].date)-Date.parse(current[i-1].date))/86400000;if(Number.isInteger(d)&&d>0)gaps.set(key(current[i]),d===1?'one_day':d===2?'two_days':'three_plus_days');}
 const dateAxis={id:'weekend',levels:['weekday','weekend'],value:r=>weekend(r.date),requested:gameDate?weekend(gameDate):null};
 const dayAxis={id:'weekday',levels:weekdays,value:r=>weekday(r.date),requested:gameDate?weekday(gameDate):null};
 const venueAxis={id:'venue_side',levels:['home','away'],value:r=>['home','away'].includes(r.venueSide)?r.venueSide:null,requested:requestedVenue};
 const gapAxis={id:'appearance_gap',levels:['one_day','two_days','three_plus_days'],value:r=>gaps.get(key(r))??null,requested:null};
 function analyze(a,scope){
  const pairs=[[dateAxis,venueAxis],[dayAxis,venueAxis],...(scope==='PLAYER'?[[dateAxis,gapAxis],[venueAxis,gapAxis]]:[])],traits=[];
  function summarize(b){
   const appearances=b.length,games=new Set(b.map(r=>r.gameId)).size,players=new Set(b.map(r=>r.playerKey)).size,ready=scope==='PLAYER'?games>=5:appearances>=15&&games>=5&&players>=5;
   const v=b.map(r=>r.stats[stat]);
   return {appearances,games,players,status:ready?'OBSERVED':'INSUFFICIENT_SAMPLE',production:ready?describe(v):null,lineComparison:ready&&Number.isFinite(line)&&line>=0?{above:v.filter(x=>x>line).length,below:v.filter(x=>x<line).length,push:v.filter(x=>x===line).length}:null};
  }
  for(const [x,y] of pairs){
   const known=a.filter(r=>x.value(r)!==null&&y.value(r)!==null);
   for(const xl of x.levels)for(const yl of y.levels){
    const cells={both:[],firstOnly:[],secondOnly:[],neither:[]};
    for(const r of known){const p=x.value(r)===xl,q=y.value(r)===yl;cells[p&&q?'both':p?'firstOnly':q?'secondOnly':'neither'].push(r);}
    const s=Object.fromEntries(Object.entries(cells).map(([k,v])=>[k,summarize(v)]));
    const comparison=summarize([...cells.firstOnly,...cells.secondOnly,...cells.neither]);
    const delta=s.both.production&&comparison.production?s.both.production.mean-comparison.production.mean:null;
    const interaction=Object.values(s).every(v=>v.production)?s.both.production.mean-s.firstOnly.production.mean-s.secondOnly.production.mean+s.neither.production.mean:null;
    const applies=x.requested!==null&&y.requested!==null?x.requested===xl&&y.requested===yl:null;
    traits.push({id:x.id+':'+xl+'|'+y.id+':'+yl,conditions:[{axis:x.id,level:xl},{axis:y.id,level:yl}],cells:s,comparison,unknownAppearances:a.length-known.length,delta,interactionContrast:interaction,direction:delta===null?'UNCONFIRMED':Math.abs(delta)<1e-9?'NEUTRAL':delta>0?'HIGHER':'LOWER',applies,dependencyGroup:scope+':SHARED_APPEARANCES'});
   }
  }
  return {scope,appearances:a.length,traits,observed:traits.filter(r=>r.delta!==null).length,interactionReady:traits.filter(r=>r.interactionContrast!==null).length};
 }
 return {...base,status:'EXPLORATORY_COMBINED_TRAITS',player:analyze(current,'PLAYER'),ownTeam:last?analyze(peers.filter(r=>r.team===last.team),'OWN_TEAM_ROLE'):null,opponent:opponent?analyze(peers.filter(r=>r.opp===opponent),'OPPONENT_ALLOWED_ROLE'):null,limitations:['Four disjoint cells per contrast; unknown conditions excluded.','Interaction contrast requires all four cells to qualify; it is descriptive and not causal.','Appearance gaps are not verified team rest.','Venue is from the perspective of the sampled player, including opponent-allowed scope.','Fixed bounded pair search; related comparisons overlap, no independent validation or multiple-testing correction.']};
}
module.exports={combinedTraits};
