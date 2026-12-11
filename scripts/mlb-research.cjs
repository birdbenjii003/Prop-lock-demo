'use strict';
const {report}=require('./research-evidence-core');
const {advanced}=require('./mlb-advanced-evidence.cjs');
const {context}=require('./mlb-baseball-context.cjs');
const {starterHandSplits}=require('./mlb-handedness.cjs');
const {TEAMS}=require('./mlb-coverage-collector.cjs');
const fields={BATTER:['hits','totalBases','homeRuns','runs','rbi','walks','strikeouts','stolenBases','plateAppearances','atBats','hitsRunsRbi'],PITCHER:['outs','battersFaced','strikeouts','hitsAllowed','walksAllowed','earnedRuns']};
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const exposure=(r,role)=>r.stats[role==='BATTER'?'plateAppearances':'battersFaced'];
const value=(r,stat)=>stat==='hitsRunsRbi'?r.stats.hits+r.stats.runs+r.stats.rbi:r.stats[stat];
const summary=(rows,stat,line)=>({games:rows.length,average:rows.length?mean(rows.map(r=>value(r,stat))):null,above:rows.filter(r=>value(r,stat)>line).length,below:rows.filter(r=>value(r,stat)<line).length,equal:rows.filter(r=>value(r,stat)===line).length});
function valid(r){
 if(r?.sport!=='MLB'||!/^mlb:[1-9]\d*$/.test(r.playerKey)||r.playerKey!=='mlb:'+r.playerId||!Number.isSafeInteger(r.playerId)||typeof r.name!=='string'||!r.name.trim()||!fields[r.role]||!/^\d+$/.test(r.gameId)||!date(r.date)||!TEAMS.includes(Number(r.team))||!TEAMS.includes(Number(r.opp))||r.team===r.opp||!r.stats)return false;
 if(!fields[r.role].filter(f=>f!=='hitsRunsRbi').every(f=>count(r.stats[f]))||exposure(r,r.role)<=0)return false;
 const s=r.stats;
 return r.role==='BATTER'?s.hits<=s.atBats&&s.atBats<=s.plateAppearances&&s.homeRuns<=s.hits&&s.totalBases>=s.hits&&s.totalBases<=4*s.hits:s.strikeouts<=s.battersFaced;
}
function deepDive(own,stat,line,opponent){
 const all=summary(own,stat,line),recent=summary(own.slice(-10),stat,line),h2h=summary(own.filter(r=>r.opp===opponent),stat,line);
 if(own.length<5)return {status:'INSUFFICIENT_HISTORY',all,recent,h2h};
 const sorted=own.map(r=>value(r,stat)).sort((a,b)=>a-b);
 return {status:'OBSERVED_HISTORY',all,recent,h2h,range:{low:sorted[Math.floor((sorted.length-1)*.1)],high:sorted[Math.ceil((sorted.length-1)*.9)]}};
}
function scenarios(own,role,stat,line,customExposure){
 const recent=own.slice(-10);
 if(recent.length<5)return {status:'INSUFFICIENT_HISTORY'};
 if(new Set(recent.map(r=>r.team)).size!==1)return {status:'MIXED_TEAM_WINDOW'};
 const rate=recent.reduce((s,r)=>s+value(r,stat),0)/recent.reduce((s,r)=>s+exposure(r,role),0);
 const observed=recent.map(r=>exposure(r,role)).sort((a,b)=>a-b);
 const assumptions=[{label:'Observed lower opportunity',opportunities:observed[0]},{label:'Observed average opportunity',opportunities:mean(observed)},{label:'Observed upper opportunity',opportunities:observed.at(-1)}];
 if(customExposure!==null)assumptions.push({label:'Custom opportunity assumption',opportunities:customExposure});
 const references=assumptions.map(a=>({...a,estimate:a.opportunities*rate}));
 return {status:'HYPOTHETICAL_OPPORTUNITY',unit:role==='BATTER'?'plateAppearances':'battersFaced',rate,references,range:{low:Math.min(...references.map(x=>x.estimate)),high:Math.max(...references.map(x=>x.estimate))}};
}
function traitMatch(own,peers,role,stat,line,opponent){
 if(!opponent)return {status:'OPPONENT_UNAVAILABLE'};
 const recent=own.slice(-10);
 if(recent.length<5||new Set(recent.map(r=>r.team)).size!==1)return {status:'INSUFFICIENT_PLAYER_TRAITS'};
 const workload=mean(recent.map(r=>exposure(r,role))),rate=recent.reduce((s,r)=>s+value(r,stat),0)/recent.reduce((s,r)=>s+exposure(r,role),0);
 const matched=[];
 for(const history of peers.values())for(let i=5;i<history.length;i++){
  const g=history[i];if(g.opp!==opponent)continue;
  const prior=history.slice(Math.max(0,i-10),i).filter(r=>r.date<g.date);
  if(prior.length<5||prior.some(r=>r.team!==g.team))continue;
  const w=mean(prior.map(r=>exposure(r,role))),v=prior.reduce((s,r)=>s+value(r,stat),0)/prior.reduce((s,r)=>s+exposure(r,role),0);
  if(Math.abs(w-workload)>Math.max(1,workload*.25)||Math.abs(v-rate)>Math.max(.03,rate*.3))continue;
  matched.push({row:g,baseline:mean(prior.map(r=>value(r,stat)))});
 }
 const sample=summary(matched.map(x=>x.row),stat,line),players=new Set(matched.map(x=>x.row.playerKey)).size,games=new Set(matched.map(x=>x.row.gameId)).size;
 const enough=sample.games>=15&&players>=5&&games>=5;
 return {status:enough?'DESCRIPTIVE_PEER_MATCH':'INSUFFICIENT_PEER_SAMPLE',sample,players,uniqueGames:games,meanBaseline:enough?mean(matched.map(x=>x.baseline)):null,meanDelta:enough?mean(matched.map(x=>value(x.row,stat)-x.baseline)):null};
}
function run(rows,{playerKey,role,stat,line,asOf,opponent=null,customExposure=null,pitchingRole=null,feeds=[]}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null});
 if(!Array.isArray(feeds)||!Array.isArray(rows)||!/^mlb:[1-9]\d*$/.test(playerKey)||!fields[role]?.includes(stat)||!Number.isFinite(line)||line<0||!date(asOf)||(opponent!==null&&!TEAMS.includes(Number(opponent)))||(customExposure!==null&&(!count(customExposure)||customExposure>100)))return fail('INVALID_INPUT');
 if(pitchingRole!==null&&(role!=='PITCHER'||!['STARTER','RELIEVER'].includes(pitchingRole)))return fail('INVALID_PITCHING_ROLE');
 opponent=opponent===null?null:String(opponent);
 const relevant=rows.filter(r=>r?.role===role);
 if(!relevant.every(valid)||new Set(relevant.map(r=>r.playerKey+':'+r.gameId)).size!==relevant.length)return fail('HISTORY_CONFLICT');
 const groups=new Map();
 for(const r of relevant.filter(r=>r.date<asOf)){if(!groups.has(r.playerKey))groups.set(r.playerKey,[]);groups.get(r.playerKey).push(r);}
 for(const g of groups.values())g.sort((a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId));
 const own=groups.get(playerKey)||[];groups.delete(playerKey);
 if(!own.length)return fail('PLAYER_HISTORY_UNAVAILABLE');
 const scoped=pitchingRole===null?own:own.filter(r=>r.pitchingRole===pitchingRole);
 const scopedPeers=pitchingRole===null?groups:new Map([...groups].map(([k,a])=>[k,a.filter(r=>r.pitchingRole===pitchingRole)]));
 const d=deepDive(scoped,stat,line,opponent);
 const s=role==='PITCHER'&&pitchingRole===null?{status:'PITCHING_ROLE_REQUIRED'}:scenarios(scoped,role,stat,line,customExposure);
 const t=role==='PITCHER'&&pitchingRole===null?{status:'PITCHING_ROLE_REQUIRED'}:traitMatch(scoped,scopedPeers,role,stat,line,opponent);
 const baseball=context(relevant,{playerKey,role,stat,line,asOf,opponent});
 const pitching=rows.filter(r=>r?.role==='PITCHER');
 const handEvidence=role==='BATTER'&&pitching.every(valid)&&new Set(pitching.map(r=>r.playerKey+':'+r.gameId)).size===pitching.length?starterHandSplits([...relevant,...pitching],{playerKey,stat,line,asOf}):null;
 const references=[],ranges=[],missing=['FULL_HISTORY_COVERAGE','VERIFIED_GAME_CONTEXT','HANDEDNESS_MATCHUP','LINEUP_AND_STARTER','WEATHER_AND_BALLPARK'],flags=[];
 if(role==='PITCHER'&&pitchingRole===null)missing.push('PITCHING_ROLE_SELECTION');
 const add=(method,label,value,kind='HISTORICAL')=>references.push({method,label,value,kind});
 if(d.status==='OBSERVED_HISTORY'){add('Deep Dive','Observed historical average',d.all.average);add('Deep Dive','Last ten observed average',d.recent.average);if(d.h2h.games>=5)add('Deep Dive','Observed opponent average',d.h2h.average);else missing.push('HEAD_TO_HEAD_SAMPLE');ranges.push({source:'Observed historical percentiles',kind:'OBSERVED',...d.range});}else missing.push('DEEP_DIVE_SAMPLE');
 if(s.status==='HYPOTHETICAL_OPPORTUNITY'){for(const r of s.references)add('Scenarios',r.label,r.estimate,'CONDITIONAL');ranges.push({source:'Hypothetical opportunities',kind:'CONDITIONAL',...s.range});}else missing.push('SCENARIO_SAMPLE');
 if(t.status==='DESCRIPTIVE_PEER_MATCH')add('Trait Match','Observed comparable-player average',t.sample.average);else missing.push('TRAIT_SAMPLE_OR_CONTEXT');
 return {...report({sport:'MLB',playerKey,stat:role+':'+stat,line,references,ranges,missing,flags}),role,pitchingRole,asOf,opponent,deepDive:d,scenarios:s,traitMatch:t,baseball,handEvidence,advanced:advanced(relevant,feeds,{playerKey,role,stat,asOf,opponent,pitchingRole}),limitations:['Observed appearances are not necessarily contiguous.','Pitching scenarios and peer comparisons require an explicit historical role selection, not a confirmed future assignment.','Trait matching uses opportunity and production rate proxies, not verified pitch or batted-ball characteristics.','Hypothetical opportunity estimates are not calibrated forecasts.']};
}
module.exports={run,deepDive,scenarios,traitMatch,fields};
