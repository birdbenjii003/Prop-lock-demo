'use strict';
const {createDeepDive,summary,volumeFor}=require('./ncaaf-deep-dive.cjs');
const {inspect}=require('./ncaaf-source-foundation.cjs');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const safe={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,automaticAdjustment:null};
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const ord=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const own=(r,k)=>Object.hasOwn(r.stats,k)&&Number.isFinite(r.stats[k]);
const current=a=>{if(!a.length)return [];let i=a.length-1;while(i>0&&a[i-1].team===a.at(-1).team)i--;return a.slice(i);};
const sourceNames={netPassingYards:'Team net passing yards',rushingYards:'Team rushing yards',totalYards:'Team total yards',rushingAttempts:'Team rushing attempts',turnovers:'Team turnovers',interceptions:'Team interceptions thrown',fumblesLost:'Team fumbles lost',firstDowns:'Team first downs'};
function sourceTeamStats(raw,game){
 if(inspect(raw,game).status!=='SOURCE_BOX_IDENTITY_VERIFIED')return null;
 const ts=raw.boxscore?.teams;if(!Array.isArray(ts)||ts.length!==2)return null;
 const result={};
 for(const t of [game.home,game.away]){
  const xs=ts.filter(x=>x.team?.id===t);if(xs.length!==1||!Array.isArray(xs[0].statistics))return null;const out={};
  for(const [k,label] of Object.entries(sourceNames)){
   const a=xs[0].statistics.filter(s=>s.name===k);if(a.length!==1)continue;const v=a[0].displayValue;
   if((typeof v==='number'||typeof v==='string')&&/^-?\d+$/.test(String(v))&&Math.abs(Number(v))<=1500&&(label.includes('yards')||Number(v)>=0))out[label]=Number(v);
  }
  for(const [key,m,a] of [['completionAttempts','Team completions','Team passing attempts'],['rushingAttempts-yards','Team rushing attempts','Team rushing yards']]){
   const v=xs[0].statistics.filter(s=>s.name===key);if(v.length!==1)continue;const x=String(v[0].displayValue).match(/^(\d+)[-/](-?\d+)$/);
   if(x&&Number(x[1])<=150&&Math.abs(Number(x[2]))<=1500&&(key!=='completionAttempts'||Number(x[2])>=Number(x[1])&&Number(x[2])<=150)){if(!Object.hasOwn(out,m))out[m]=Number(x[1]);if(!Object.hasOwn(out,a))out[a]=Number(x[2]);}
  }
  result[t]=out;
 }
 return {gameId:game.id,date:game.date,home:game.home,away:game.away,teams:result};
}
function related(stat){
 if(['Passing Yards','Passing TDs','Passing Attempts','Completions','Interceptions','Receiving Yards','Receiving TDs','Receptions','Longest Reception'].includes(stat))return ['Team net passing yards','Team passing attempts','Team completions','Team interceptions thrown'];
 if(['Rushing Yards','Rushing TDs','Carries','Longest Rush'].includes(stat))return ['Team rushing yards','Team rushing attempts'];
 if(stat==='Rushing + Receiving Yards')return ['Team rushing yards','Team net passing yards','Team passing attempts','Team rushing attempts'];
 if(['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive TDs','Defensive Interceptions','Interception Yards','Interception TDs'].includes(stat))return ['Team passing attempts','Team rushing attempts','Team net passing yards','Team rushing yards','Team turnovers','Team interceptions thrown'];
 if(stat.startsWith('Fumbles'))return ['Team fumbles lost','Team turnovers'];return [];
}
function aggregate(rows,stat){const v=rows.filter(r=>own(r,stat)).map(r=>r.stats[stat]);return v.length?{value:stat.startsWith('Longest')?Math.max(...v):v.reduce((s,x)=>s+x,0),players:v.length}:null;}
function teamIndex(rows,games,sourceEvidence=new Map()){
 const grouped=new Map();for(const r of rows){const a=grouped.get(r.gameId)??[];a.push(r);grouped.set(r.gameId,a);}
 const index=new Map();
 for(const g of games){const a=grouped.get(g.id)??[];if(!a.length||a.some(r=>r.date!==g.date||![g.home,g.away].includes(r.team)||r.opponent!==(r.team===g.home?g.away:g.home)))continue;const h=a.filter(r=>r.team===g.home),v=a.filter(r=>r.team===g.away);if(!h.length||!v.length)continue;
  const source=sourceEvidence.get(g.id),valid=source?.gameId===g.id&&source.date===g.date&&source.home===g.home&&source.away===g.away;
  for(const [team,opp,us,them] of [[g.home,g.away,h,v],[g.away,g.home,v,h]]){const list=index.get(team)??[];const stats=x=>Object.fromEntries(STATS.flatMap(k=>{const q=aggregate(x,k);return q?[[k,q]]:[];}));list.push({gameId:g.id,date:g.date,start:g.start,opponent:opp,produced:stats(us),allowed:stats(them),sourceProduced:valid?source.teams[team]??{}:{},sourceAllowed:valid?source.teams[opp]??{}:{}});index.set(team,list);}
 }
 for(const a of index.values())a.sort(ord);return index;
}
function sample(v){const a=v.filter(Number.isFinite);return {games:a.length,average:a.length>=5?mean(a):null,min:a.length>=5?Math.min(...a):null,max:a.length>=5?Math.max(...a):null};}
function opponentContext(index,opponent,stat,asOf){
 const a=(index.get(opponent)??[]).filter(x=>x.date<asOf);
 const aggregateSide=(rs,key)=>sample(rs.map(x=>x[key]?.[stat]?.value));
 const source=Object.fromEntries(related(stat).map(k=>[k,{produced:sample(a.map(x=>x.sourceProduced[k])),allowed:sample(a.map(x=>x.sourceAllowed[k]))}]));
 // Compare each exposed team's source-reported production with its own strictly earlier totals.
 const relative={};for(const k of related(stat)){const pairs=[];for(const g of a){const v=g.sourceAllowed[k];if(!Number.isFinite(v))continue;const prior=(index.get(g.opponent)??[]).filter(x=>x.date<g.date&&Number.isFinite(x.sourceProduced[k])).slice(-10);if(prior.length>=5)pairs.push({team:g.opponent,delta:v-mean(prior.map(x=>x.sourceProduced[k]))});}const teams=new Set(pairs.map(x=>x.team)).size;relative[k]={pairedGames:pairs.length,distinctTeams:teams,meanDelta:pairs.length>=5&&teams>=3?mean(pairs.map(x=>x.delta)):null};}
 return {opponent,gameCount:a.length,status:opponent===null?'OPPONENT_UNAVAILABLE':a.length>=5?'OBSERVED_OPPONENT_CONTEXT':'INSUFFICIENT_OPPONENT_GAMES',observedPlayerAggregates:{kind:stat.startsWith('Longest')?'MAX_OF_OBSERVED_PLAYER_VALUES_NOT_FULL_TEAM_TOTAL':'SUM_OF_OBSERVED_PLAYER_VALUES_NOT_FULL_TEAM_TOTAL',produced:aggregateSide(a,'produced'),allowed:aggregateSide(a,'allowed'),recent5Allowed:aggregateSide(a.slice(-5),'allowed')},sourceTeamStats:{kind:'SOURCE_REPORTED_CORRELATED_TEAM_FIELDS_NOT_PLAYER_PROJECTIONS',metrics:source},relativeOpponent:relative,conferenceStrength:null,automaticAdjustment:null};
}
function dims(stat){const k=volumeFor(stat),out=[...new Set([stat,...k])];if(out.length===1){const peer={'Carries':'Rushing Yards','Passing Attempts':'Passing Yards','Receptions':'Receiving Yards','Total Tackles':'Solo Tackles','Solo Tackles':'Total Tackles','Sacks':'Total Tackles','Tackles for Loss':'Total Tackles','Passes Defended':'Total Tackles','QB Hurries':'Total Tackles','Defensive TDs':'Total Tackles','Field Goal Attempts':'Field Goals Made','Extra Point Attempts':'Extra Points Made','Punts':'Punt Yards','Kick Returns':'Kick Return Yards','Punt Returns':'Punt Return Yards'}[stat];if(peer)out.push(peer);}return out;}
function profile(rows,stat){const fields=dims(stat);if(fields.length<2)return null;const a=rows.slice(-10).filter(r=>fields.every(k=>own(r,k)));if(a.length<5||new Set(a.map(r=>r.date)).size!==a.length)return null;return {games:a.length,values:Object.fromEntries(fields.map(k=>[k,mean(a.map(r=>r.stats[k]))])),kind:'OBSERVED_MULTI_STAT_PROFILE_NOT_VERIFIED_POSITION'};}
const match=(a,b)=>a&&b&&Object.keys(a.values).every(k=>Math.abs(a.values[k]-b.values[k])<=Math.max(k.includes('Yards')||k.startsWith('Longest')?10:1,Math.abs(a.values[k])*.3));
const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',hourCycle:'h23'});
const easternHour=s=>{const d=Date.parse(s);return Number.isFinite(d)?Number(clock.format(d)):null;};
function calendar(rows,stat,line){const a={weekday:[],weekend:[],dayKickoffET:[],eveningKickoffET:[],unknownKickoff:[]},days={};for(const r of rows){const d=new Date(r.date+'T12:00:00Z').getUTCDay();a[d===0||d===6?'weekend':'weekday'].push(r);const hour=easternHour(r.start);a[hour===null?'unknownKickoff':hour<18?'dayKickoffET':'eveningKickoffET'].push(r);(days[d]??=[]).push(r);}return {splits:Object.fromEntries(Object.entries(a).map(([k,v])=>[k,summary(v,stat,line)])),dayOfWeek:Object.fromEntries(Array.from({length:7},(_,d)=>[String(d),summary(days[d]??[],stat,line)])),kickoffBasis:'EASTERN_SCHEDULED_TIME_NOT_VENUE_DAYLIGHT',birthday:null,travel:null,verifiedTeamRest:false};}
function createTraitMatch(rows,games=[],sourceEvidence=new Map()){
 const deep=createDeepDive(rows),groups=new Map(),candidates=new Map();if(!Array.isArray(rows)||rows.some(r=>!r||!r.stats||typeof r.stats!=='object'||typeof r.date!=='string'||typeof r.gameId!=='string'))return {run:()=>({status:'UNAVAILABLE',reason:'HISTORY_INVALID',...safe})};if(Array.isArray(rows))for(const r of rows){if(!r||!r.playerKey)continue;const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 for(const a of groups.values()){a.sort(ord);for(let i=0;i<a.length;i++){const r=a[i],prior=current(a.slice(0,i).filter(x=>x.date<r.date));if(prior.length<5||prior.at(-1).team!==r.team)continue;for(const stat of Object.keys(r.stats)){const p=profile(prior,stat);if(!p)continue;const key=r.opponent+'|'+stat,list=candidates.get(key)??[];list.push({row:r,profile:p});candidates.set(key,list);}}}
 const index=teamIndex(rows,games,sourceEvidence);
 function run(input){const d=deep.run(input);if(!d.currentTeam)return {status:'UNAVAILABLE',reason:d.reason??d.status,...safe};const history=current(groups.get(d.playerKey).filter(r=>r.date<d.asOf)),p=profile(history,d.stat),eligible=(candidates.get(d.opponent+'|'+d.stat)??[]).filter(x=>x.row.date<d.asOf&&x.row.playerKey!==d.playerKey),matched=eligible.filter(x=>match(p,x.profile));
  const n=matched.length,players=new Set(matched.map(x=>x.row.playerKey)).size,ngames=new Set(matched.map(x=>x.row.gameId)).size,ready=n>=15&&players>=5&&ngames>=5,o=opponentContext(index,d.opponent,d.stat,d.asOf),cal=calendar(history,d.stat,d.line);
  return {...safe,status:d.opponent===null?'OPPONENT_UNAVAILABLE':!p?'INSUFFICIENT_PLAYER_TRAITS':ready?'DESCRIPTIVE_TRAIT_MATCH':'INSUFFICIENT_PEER_SAMPLE',sport:'NCAAF',playerKey:d.playerKey,stat:d.stat,line:d.line,asOf:d.asOf,opponent:d.opponent,historicalTeam:d.historicalTeam,playerProfile:p,headToHead:d.headToHead,opponentContext:o,peerSample:{eligible:eligible.length,appearances:n,players,games:ngames,average:ready?mean(matched.map(x=>x.row.stats[d.stat])):null,meanDelta:ready?mean(matched.map(x=>x.row.stats[d.stat]-x.profile.values[d.stat])):null,kind:'DESCRIPTIVE_FIXED_TOLERANCE_SIMILAR_OBSERVED_PROFILES'},calendar:cal,venue:d.venue,reliability:{profileReady:!!p,peerReady:ready,opponentGamesReady:o.gameCount>=5,sourceReady:Object.values(o.sourceTeamStats.metrics).some(x=>x.allowed.average!==null),relativeReady:Object.values(o.relativeOpponent).some(x=>x.meanDelta!==null),calendarReady:Object.values(cal.splits).some(x=>x.average!==null),combinedScore:null,independentCalibration:false},limitations:['Similar players are matched using fixed observed stat/volume tolerances, not verified positions or defensive assignments.','Team box fields are correlated context; player aggregates may omit appearances.','Birthday, travel, conference strength and actual local daylight are unverified.']};
 }
 return {run};
}
module.exports={createTraitMatch,sourceTeamStats,teamIndex,opponentContext,profile,related};
