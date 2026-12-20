'use strict';
const {createResearch}=require('./ncaab-research.cjs');
const {profiles}=require('./ncaab-history-foundation.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const METHODS={deepDive:'Deep Dive',scenarios:'Scenarios',traitMatch:'Trait Match'};
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const disabled={projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null};
const unavailable=reason=>({status:'UNAVAILABLE',reason,sport:'NCAAB',...disabled});
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
function createWorkspace({rows,teamEvidence,liveEvidence}={}){
 if(!Array.isArray(rows)||rows.some(r=>!r||!validDate(r.date)||!Number.isFinite(r.minutes)||r.minutes>90))return {search:()=>unavailable('HISTORY_INVALID'),run:()=>unavailable('HISTORY_INVALID')};
 const verified=profiles(rows);
 if(verified.status!=='NORMALIZED_HISTORY')return {search:()=>unavailable(verified.reason??verified.status),run:()=>unavailable(verified.reason??verified.status)};
 const engine=createResearch(rows,{teamEvidence,liveEvidence}),byPlayer=new Map();
 for(const r of rows){const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}
 for(const a of byPlayer.values())a.sort(order);
 function search({query,asOf,limit=25}={}){
  if(typeof query!=='string'||!query.trim()||query.length>100||!validDate(asOf)||!Number.isInteger(limit)||limit<1||limit>100)return unavailable('INVALID_SEARCH');
  const needle=query.trim().toLowerCase(),matches=[];
  for(const [playerKey,history] of byPlayer){
   const prior=history.filter(r=>r.date<asOf);if(!prior.length)continue;const last=prior.at(-1),name=typeof last.name==='string'?last.name:null;
   if(playerKey!==needle&&last.playerId!==needle&&!name?.toLowerCase().includes(needle))continue;
   const sameDate=prior.filter(r=>r.date===last.date),teams=new Set(sameDate.map(r=>r.team));let i=prior.length-1;
   while(i>0&&prior[i-1].team===last.team)i--;
   matches.push({playerKey,name,latestObservedTeam:teams.size===1?last.team:null,latestAppearanceDate:last.date,historicalAppearances:prior.length,currentHistoricalTeamAppearances:teams.size===1?prior.length-i:null,observedOpponents:[...new Set(prior.map(r=>r.opponent))].sort(),verifiedCurrentRoster:false});
  }
  matches.sort((a,b)=>Number(b.playerKey===needle||b.playerKey.split(':').at(-1)===needle)-Number(a.playerKey===needle||a.playerKey.split(':').at(-1)===needle)||(a.name??'').localeCompare(b.name??'')||a.playerKey.localeCompare(b.playerKey));
  return {status:'HISTORICAL_PLAYER_SEARCH',sport:'NCAAB',asOf,totalMatches:matches.length,players:matches.slice(0,limit),supportedStats:Object.keys(NBA_STATS),coverage:'BOUNDED_ACCEPTED_HISTORY_ONLY',...disabled};
 }
 function run(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))return unavailable('INVALID_INPUT');
  const {method='all',...request}=input;
  if(method!=='all'&&!Object.hasOwn(METHODS,method))return unavailable('INVALID_METHOD');
  const report=engine.run(request);if(!report.deepDive||!report.scenarios||!report.traitMatch)return {...unavailable(report.reason??report.status),method};
  const base={sport:'NCAAB',playerKey:report.playerKey,stat:report.stat,line:report.line,asOf:report.asOf,opponent:report.opponent,method,coverage:'BOUNDED_ACCEPTED_HISTORY_ONLY',marketLineVerified:false,calibrationVerified:false,...disabled};
  if(method==='all')return {...base,status:report.status,report};
  return {...base,status:report[method].status,detail:report[method],references:report.references.filter(r=>r.method===METHODS[method]),overallResearchGaps:report.missing};
 }
 return {search,run};
}
if(require.main===module){
 try{
  const season=Number(process.argv[2]),input=JSON.parse(process.argv[3]??'null');
  if(!input||!['search','research'].includes(input.action))throw new Error('Expected season followed by JSON with action search or research');
  const {action,...params}=input,workspace=createWorkspace(require('./ncaab-current-cache-research.cjs').loadCache({season}));
  const out=action==='search'?workspace.search(params):workspace.run(params);console.log(JSON.stringify(out,null,2));if(out.status==='UNAVAILABLE')process.exitCode=1;
 }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={createWorkspace,METHODS};
