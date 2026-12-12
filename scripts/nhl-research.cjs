'use strict';
const {report}=require('./research-evidence-core');
const {profile,compare,opponentEvidence}=require('./nhl-trait-profile.cjs');
const {conditions}=require('./nhl-scenario-conditions.cjs');
const {context}=require('./nhl-hockey-context.cjs');
const {fields}=require('./nhl-history-foundation.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const summary=(a,stat,line)=>({games:a.length,average:a.length?mean(a.map(r=>r.stats[stat])):null,above:a.filter(r=>r.stats[stat]>line).length,below:a.filter(r=>r.stats[stat]<line).length,equal:a.filter(r=>r.stats[stat]===line).length});
function valid(r){
 if(r?.sport!=='NHL'||!Number.isSafeInteger(r.playerId)||r.playerId<=0||r.playerKey!=='nhl:'+r.playerId||!id(r.gameId)||!date(r.date)||!id(r.team)||!id(r.opp)||r.team===r.opp||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!fields[r.role]?.every(k=>count(r.stats?.[k])))return false;
 const s=r.stats;
 return r.role==='SKATER'?s.points===s.goals+s.assists&&s.goals<=s.shots&&s.powerPlayGoals<=s.goals:s.saves+s.goalsAgainst===s.shotsAgainst;
}
function deepDive(own,stat,line,opponent){
 const all=summary(own,stat,line),recent=summary(own.slice(-10),stat,line),h2h=summary(own.filter(r=>r.opp===opponent),stat,line);
 const venue=Object.fromEntries(['home','away'].map(side=>[side,summary(own.filter(r=>r.venueSide===side),stat,line)]));
 if(own.length<5)return {status:'INSUFFICIENT_HISTORY',all,recent,h2h,venue};
 const a=own.map(r=>r.stats[stat]).sort((a,b)=>a-b);
 return {status:'OBSERVED_HISTORY',all,recent,h2h,venue,range:{low:a[Math.floor((a.length-1)*.1)],high:a[Math.ceil((a.length-1)*.9)]}};
}
const rate=(a,stat)=>60*a.reduce((s,r)=>s+r.stats[stat],0)/a.reduce((s,r)=>s+r.seconds,0);
function scenarios(own,stat,customMinutes){
 const a=own.slice(-10);
 if(a.length<5)return {status:'INSUFFICIENT_HISTORY'};
 if(new Set(a.map(r=>r.team)).size!==1)return {status:'MIXED_TEAM_WINDOW'};
 const r=rate(a,stat),m=a.map(x=>x.seconds/60);
 const assumptions=[{label:'Observed lower ice time',minutes:Math.min(...m)},{label:'Observed average ice time',minutes:mean(m)},{label:'Observed upper ice time',minutes:Math.max(...m)}];
 if(customMinutes!==null)assumptions.push({label:'Custom ice time assumption',minutes:customMinutes});
 const references=assumptions.map(x=>({...x,estimate:x.minutes*r}));
 return {status:'HYPOTHETICAL_ICE_TIME',unit:'minutes',rate:r,references,range:{low:Math.min(...references.map(x=>x.estimate)),high:Math.max(...references.map(x=>x.estimate))}};
}
function traitMatch(own,peers,role,stat,line,opponent){
 if(!opponent)return {status:'OPPONENT_UNAVAILABLE'};
 const recent=own.slice(-10),pos=recent.at(-1)?.position;
 if(recent.length<5||new Set(recent.map(r=>r.team)).size!==1||(role==='SKATER'&&(!['C','L','R','D'].includes(pos)||recent.some(r=>r.position!==pos))))return {status:'INSUFFICIENT_PLAYER_TRAITS'};
 const workload=mean(recent.map(r=>r.seconds)),production=rate(recent,stat),matched=[];
 for(const a of peers.values())for(let i=5;i<a.length;i++){
  const g=a[i];if(g.opp!==opponent||(role==='SKATER'&&g.position!==pos))continue;
  const prior=a.slice(Math.max(0,i-10),i).filter(r=>r.date<g.date);
  if(prior.length<5||prior.some(r=>r.team!==g.team||(role==='SKATER'&&r.position!==pos)))continue;
  if(Math.abs(mean(prior.map(r=>r.seconds))-workload)>Math.max(120,workload*.25)||Math.abs(rate(prior,stat)-production)>Math.max(.03,production*.3))continue;
  if(!compare(recent,prior,role).compatible)continue;
  matched.push({row:g,baseline:mean(prior.map(r=>r.stats[stat]))});
 }
 const sample=summary(matched.map(x=>x.row),stat,line),players=new Set(matched.map(x=>x.row.playerKey)).size,uniqueGames=new Set(matched.map(x=>x.row.gameId)).size;
 const enough=sample.games>=15&&players>=5&&uniqueGames>=5;
 return {status:enough?'DESCRIPTIVE_PEER_MATCH':'INSUFFICIENT_PEER_SAMPLE',sample,players,uniqueGames,meanBaseline:enough?mean(matched.map(x=>x.baseline)):null,meanDelta:enough?mean(matched.map(x=>x.row.stats[stat]-x.baseline)):null};
}
function run(rows,{playerKey,role,stat,line,asOf,opponent=null,goalieRole=null,customMinutes=null}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null});
 if(!Array.isArray(rows)||typeof playerKey!=='string'||!/^nhl:[1-9]\d*$/.test(playerKey)||!fields[role]?.includes(stat)||!Number.isFinite(line)||line<0||!date(asOf)||(opponent!==null&&!id(String(opponent)))||(customMinutes!==null&&(!Number.isFinite(customMinutes)||customMinutes<0||customMinutes>65)))return fail('INVALID_INPUT');
 if(goalieRole!==null&&(role!=='GOALIE'||!['STARTER','RELIEVER'].includes(goalieRole)))return fail('INVALID_GOALIE_ROLE');
 opponent=opponent===null?null:String(opponent);
 const relevant=rows.filter(r=>r?.role===role);
 if(!relevant.every(valid)||new Set(relevant.map(r=>r.playerKey+':'+r.gameId)).size!==relevant.length)return fail('HISTORY_CONFLICT');
 const groups=new Map();
 for(const r of relevant.filter(r=>r.date<asOf&&(goalieRole===null||r.goalieRole===goalieRole))){if(!groups.has(r.playerKey))groups.set(r.playerKey,[]);groups.get(r.playerKey).push(r);}
 for(const a of groups.values())a.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const own=groups.get(playerKey)||[];groups.delete(playerKey);
 if(!own.length)return fail('PLAYER_HISTORY_UNAVAILABLE');
 const d=deepDive(own,stat,line,opponent),s=role==='GOALIE'&&goalieRole===null?{status:'GOALIE_ROLE_REQUIRED'}:scenarios(own,stat,customMinutes),t=role==='GOALIE'&&goalieRole===null?{status:'GOALIE_ROLE_REQUIRED'}:traitMatch(own,groups,role,stat,line,opponent);
 if(s.status==='HYPOTHETICAL_ICE_TIME')s.conditions=conditions(own,{stat,line,role,opponent});
 if(t.status==='DESCRIPTIVE_PEER_MATCH'||t.status==='INSUFFICIENT_PEER_SAMPLE'){
  t.profile=profile(own.slice(-10),role);
  t.opponentEvidence=opponentEvidence(relevant,{role,position:own.at(-1).position,opponent,stat,line,asOf,playerKey,goalieRole});
  t.conflict=t.status==='DESCRIPTIVE_PEER_MATCH'&&t.opponentEvidence.average!==null&&(t.sample.average-line)*(t.opponentEvidence.average-line)<0;
 }
 const references=[],ranges=[],missing=['FULL_HISTORY_COVERAGE','VERIFIED_GAME_CONTEXT','LINE_COMBINATIONS','SPECIAL_TEAMS_USAGE','CONFIRMED_GOALIE'],flags=[];
 const add=(method,label,value,kind='HISTORICAL')=>references.push({method,label,value,kind});
 if(d.status==='OBSERVED_HISTORY'){add('Deep Dive','Observed historical average',d.all.average);add('Deep Dive','Last ten observed average',d.recent.average);if(d.h2h.games>=5)add('Deep Dive','Observed opponent average',d.h2h.average);else missing.push('HEAD_TO_HEAD_SAMPLE');ranges.push({source:'Observed historical percentiles',kind:'OBSERVED',...d.range});}else missing.push('DEEP_DIVE_SAMPLE');
 if(s.status==='HYPOTHETICAL_ICE_TIME'){for(const a of s.references)add('Scenarios',a.label,a.estimate,'CONDITIONAL');ranges.push({source:'Hypothetical ice time',kind:'CONDITIONAL',...s.range});}else missing.push('SCENARIO_SAMPLE_OR_ROLE');
 if(s.conditions){
  if(s.conditions.conflict)flags.push('NHL_SCENARIO_CONDITION_CONFLICT');
  for(const split of s.conditions.splits)if(split.status==='OBSERVED_CONDITION'){
   add('Scenarios','Historical condition: '+split.label,split.average);
   ranges.push({source:'Historical condition: '+split.label,kind:'OBSERVED',...split.range});
  }
 }
 if(t.opponentEvidence?.average!=null)add('Trait Match','Observed opponent position or role average',t.opponentEvidence.average);
 if(t.conflict)flags.push('NHL_TRAIT_OPPONENT_CONFLICT');
 if(t.status==='DESCRIPTIVE_PEER_MATCH')add('Trait Match','Observed comparable-player average',t.sample.average);else missing.push('TRAIT_SAMPLE_OR_CONTEXT');
 return {...report({sport:'NHL',playerKey,stat:role+':'+stat,line,references,ranges,missing,flags}),role,goalieRole,asOf,opponent,deepDive:d,scenarios:s,traitMatch:t,hockey:context(own,rows.filter(valid),{role,opponent,asOf}),evidenceDependence:{independentMethods:false,combinedScore:null,groups:[{methods:['Deep Dive','Scenarios'],reason:'Shared player appearances'},{methods:['Trait Match'],reason:'Peer and opponent samples may overlap and use player profile'}]},limitations:['Observed appearances need not be contiguous.','Goalie roles are historical, not confirmed upcoming assignments.','Peer matching uses position, ice time and production-rate proxies, not verified tactical traits.','Conditional ice-time estimates are not calibrated forecasts.']};
}
module.exports={run,deepDive,scenarios,traitMatch,fields};

async function research(rows,options,{team,club,season,fetcher=fetch,clock=Date.now}={}){
 const historical=run(rows,options);
 if(!historical.deepDive)return historical;
 if(options.asOf!==new Date(clock()).toISOString().slice(0,10))return {...historical,currentContext:{status:'UNAVAILABLE',reason:'HISTORICAL_RESEARCH_DATE',requests:0}};
 const currentContext=await require('./nhl-current-context.cjs').acquire({team,club,season,fetcher,clock});
 if(currentContext.status!=='MATCHED_SCHEDULE_CONTEXT')return {...historical,currentContext};
 if(options.opponent!=null&&String(options.opponent)!==String(currentContext.opponent))return {...historical,currentContext:{status:'UNAVAILABLE',reason:'RESEARCH_OPPONENT_CONFLICT',requests:currentContext.requests}};
 const updated=run(rows,{...options,opponent:String(currentContext.opponent)});
 return {...updated,currentContext,contextAdjustmentsEnabled:false,currentTeamMembershipVerified:false};
}
module.exports.research=research;
