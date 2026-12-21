'use strict';
(function(root){
const core=typeof module!=='undefined'?require('./trait-feature-core'):root.traitFeatureCore;
const dimensions={
 'Points':['Points','Three Pointers Made','Assists'],'Rebounds':['Rebounds','Blocks','Points'],'Assists':['Assists','Turnovers','Points'],'Three Pointers Made':['Three Pointers Made','Points','Assists'],'Steals':['Steals','Blocks','Turnovers'],'Blocks':['Blocks','Rebounds','Steals'],'Turnovers':['Turnovers','Assists','Points'],'Points + Rebounds + Assists':['Points','Rebounds','Assists'],'Points + Rebounds':['Points','Rebounds','Blocks'],'Points + Assists':['Points','Assists','Turnovers'],'Rebounds + Assists':['Rebounds','Assists','Points']};
const floors={'Points':5,'Rebounds':2.5,'Assists':2,'Three Pointers Made':1,'Steals':.75,'Blocks':.75,'Turnovers':1};
const teams=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function run(profile,line,{profiles=[],opponent,asOf,multiTrait=false}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false});
 const valid=p=>p?.sport==='NBA'&&p.source==='historical'&&/^nba:\d+$/.test(p.playerKey)&&typeof p.stat==='string'&&Array.isArray(p.records)&&p.records.every(r=>r&&/^\d+$/.test(r.gameId)&&date(r.date)&&teams.has(r.team)&&teams.has(r.opp)&&r.team!==r.opp&&Number.isInteger(r.value)&&r.value>=0&&Number.isFinite(r.minutes)&&r.minutes>0&&r.minutes<=100)&&new Set(p.records.map(r=>r.gameId)).size===p.records.length;
 if(!valid(profile)||!Number.isFinite(line)||line<0||!date(asOf)||!teams.has(opponent)||!Array.isArray(profiles))return fail('INVALID_INPUT');
 const prior=p=>p.records.filter(r=>r.date<asOf).sort((a,b)=>a.date.localeCompare(b.date));
 const own=prior(profile),recent=own.slice(-10);
 if(recent.length<5)return fail('INSUFFICIENT_PLAYER_HISTORY');
 const mean=(rows,k)=>rows.reduce((a,r)=>a+r[k],0)/rows.length;
 const minutes=mean(recent,'minutes'),rate=recent.reduce((a,r)=>a+r.value,0)/recent.reduce((a,r)=>a+r.minutes,0);
 const summary=rows=>({games:rows.length,average:rows.length?mean(rows,'value'):null,minutes:rows.length?mean(rows,'minutes'):null,above:rows.filter(r=>r.value>line).length,below:rows.filter(r=>r.value<line).length,equal:rows.filter(r=>r.value===line).length});
 const peers=[],seen=new Set(),grouped=new Map();
 for(const p of profiles){if(!grouped.has(p?.playerKey))grouped.set(p?.playerKey,[]);grouped.get(p?.playerKey).push(p);}
 const dims=dimensions[profile.stat];
 if(multiTrait&&!dims)return fail('UNSUPPORTED_TRAIT_STAT');
 const feature=(p,before)=>core.windowFeatures((grouped.get(p.playerKey)||[]).filter(q=>q.sport==='NBA'&&q.source==='historical'&&q.name===p.name&&valid(q)),dims,{before,scale:36});
 const selected=multiTrait?feature(profile,asOf):null;
 if(multiTrait&&selected.status!=='OBSERVED_FEATURES')return fail(selected.reason||'PLAYER_TRAITS_UNAVAILABLE');
 const tolerances=multiTrait?Object.fromEntries(dims.map(d=>[d,Math.max(floors[d],selected.rates[d]*.30)])):null;
 let candidates=0,featureUnavailable=0,traitMismatch=0;
 for(const p of profiles){
  if(p?.stat!==profile.stat||p.playerKey===profile.playerKey)continue;
  if(!valid(p)||seen.has(p.playerKey))return fail('PEER_HISTORY_CONFLICT');
  seen.add(p.playerKey);
  const history=prior(p);
  // Match by prior workload and production rate, never by the target game outcome.
  for(let i=5;i<history.length;i++){
   const g=history[i];if(g.opp!==opponent)continue;
   const baseline=history.slice(Math.max(0,i-10),i);
   if(baseline.some(r=>r.team!==g.team)||baseline.at(-1).date>=g.date)continue;
   const m=mean(baseline,'minutes'),v=baseline.reduce((a,r)=>a+r.value,0)/baseline.reduce((a,r)=>a+r.minutes,0);
   if(Math.abs(m-minutes)>5||Math.abs(v-rate)>Math.max(.05,rate*.25))continue;
   candidates++;
   if(multiTrait){
    const f=feature(p,g.date);
    if(f.status!=='OBSERVED_FEATURES'||f.team!==g.team||f.latestDate!==baseline.at(-1).date||Math.abs(f.averageMinutes-m)>1e-5){featureUnavailable++;continue;}
    if(!core.compare(selected,f,tolerances).matches){traitMismatch++;continue;}
   }
   peers.push({playerKey:p.playerKey,gameId:g.gameId,date:g.date,value:g.value,minutes:g.minutes,baseline:mean(baseline,'value'),delta:g.value-mean(baseline,'value')});
  }
 }
 const sample=summary(peers),players=new Set(peers.map(r=>r.playerKey)).size,uniqueGames=new Set(peers.map(r=>r.gameId)).size;
 const enough=peers.length>=15&&players>=5&&uniqueGames>=5;
 const h2h=summary(own.filter(r=>r.opp===opponent));
 const delta=enough?mean(peers,'delta'):null;
 const tendency=!enough?'INSUFFICIENT_SAMPLE':delta>Math.max(0.5,mean(peers,'baseline')*.05)?'HIGHER_OBSERVED_PRODUCTION':delta< -Math.max(0.5,mean(peers,'baseline')*.05)?'LOWER_OBSERVED_PRODUCTION':'LITTLE_OBSERVED_CHANGE';
 return {mode:multiTrait?'MULTI_TRAIT':'WORKLOAD_RATE',traitDimensions:multiTrait?dims:null,traitTolerances:tolerances,selection:{candidates,featureUnavailable,traitMismatch},tendency,status:enough?'DESCRIPTIVE_TRAIT_MATCH':'INSUFFICIENT_PEER_SAMPLE',opponent,asOf,line,playerTrait:{games:recent.length,minutes,productionPerMinute:rate,average:mean(recent,'value'),latestDate:recent.at(-1).date},headToHead:h2h,peerSample:{...sample,players,uniqueGames,meanDelta:enough?mean(peers,'delta'):null,meanBaseline:enough?mean(peers,'baseline'):null,latestDate:peers.reduce((a,r)=>r.date>a?r.date:a,'')||null},conflict:enough&&(mean(recent,'value')-line)*(sample.average-line)<0,projection_enabled:false,automaticAdjustment:null,limitations:['Comparable workload and production rate are statistical proxies, not verified positions, defensive assignments or play styles.','Historical opponent results are descriptive and may reflect roster or role changes.','Peer selection uses each peer’s preceding appearances; selected player reference uses latest recorded appearances. This is not a historical predictive backtest.','No current-season completeness or causal defensive effect is established.']};
}
if(typeof module!=='undefined')module.exports={nbaTraitMatch:run,traitDimensions:dimensions,traitFloors:floors};else root.nbaTraitMatch=run;
})(typeof window!=='undefined'?window:null);

