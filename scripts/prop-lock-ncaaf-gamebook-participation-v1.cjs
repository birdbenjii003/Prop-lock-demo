'use strict';
// Verify explicit school participation against exact retained game/player identities.
// A listed substitute has no established defensive snap count or starting unit.
const fs=require('node:fs'),path=require('node:path');
const {loadArchives}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {validateBatch}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {indexGame,identity}=require('./prop-lock-ncaaf-school-identity.cjs');
const {positive}=require('./prop-lock-ncaaf-defensive-completion.cjs');
const {candidateCoverage}=require('./prop-lock-ncaaf-gamebook-expansion-stage15.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const manifest=require('./prop-lock-ncaaf-gamebook-participation-v1.json');
const canon=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
function loadAll(){
 const a=loadArchives(),dir='.ncaaf-rivalry-2025',extra=loadNormalized({dir,dates:['2025-11-28']});
 assertFiles(dir,extra);validateSeason(extra,2025);
 if(extra.games.length!==1||extra.games[0].id!=='401752786'||a[2025].games.some(g=>g.id===extra.games[0].id))throw Error('RIVALRY_EXTENSION_REQUIRED');
 a[2025]={...a[2025],games:[...a[2025].games,...extra.games],rows:[...a[2025].rows,...extra.rows]};
 validateSeason(a[2025],2025);return a;
}
function archiveGame(a,gameId){
 for(const year of [2024,2025]){
  const g=a[year].games.find(g=>g.id===gameId);if(!g)continue;
  const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':a[year].dir;
  return {g,raw:JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),rows:a[year].rows.filter(r=>r.gameId===g.id)};
 }
 throw Error('RETAINED_GAME_MISSING');
}
function plan(a,p){
 if(p.report?.contract!=='ncaaf-gamebook-expansion-v19'||p.report.retryStatus!=='ALTERNATE_SOURCE_VERIFIED'||p.report.failures?.length!==0||p.reports?.length!==129||p.candidateRows?.length!==5354||p.report.verifiedOutcomesAdded!==0||p.report.calibrationVerified!==false||p.report.projection_enabled!==false||!p.report.candidateCoverageAfter?.every(x=>x.coverageReady)||!p.report.conditionalCoverage?.every(x=>x.coverageReady))throw Error('VALIDATED_STAGE19_CACHE_REQUIRED');
 validateBatch({report:{...p.report,contract:'ncaaf-gamebook-expansion-v1',reports:p.reports},candidateRows:p.candidateRows},a);
 if(manifest.length!==129||new Set(manifest.map(s=>s.url)).size!==129)throw Error('MANIFEST_SCOPE');
 return p.reports.map(r=>{
  const {g,raw}=archiveGame(a,r.gameId),s=manifest.filter(x=>x.date===g.date&&Object.values(x.teams).includes(g.home)&&Object.values(x.teams).includes(g.away));
  if(s.length!==1||s[0].gameId&&s[0].gameId!==g.id)throw Error('MANIFEST_GAME_CONFLICT:'+g.id);
  const x=s[0],scores=raw.header.competitions[0].competitors;
  for(const [n,t] of Object.entries(x.teams))if(Number(scores.find(c=>c.team.id===t)?.score)!==x.scores[n])throw Error('MANIFEST_SCORE_CONFLICT:'+g.id);
  if(new URL(x.url).protocol!=='https:')throw Error('NON_SCHOOL_URL');
  return {...x,gameId:g.id};
 });
}
function participation(game,raw,rows,candidates,source){
 if(source.gameId!==game.id||source.date!==game.date||Object.keys(source.scores??{}).length!==2||[game.home,game.away].some(t=>Number(raw.header.competitions[0].competitors.find(x=>x.team.id===t)?.score)!==source.scores[t]))throw Error('PARTICIPATION_GAME_CONFLICT');
 if(!Array.isArray(source.participants)||!source.participants.length||typeof source.substitutesComplete!=='boolean')throw Error('PARTICIPATION_SCHEMA');
 const ids=indexGame(game,raw),byKey=new Map(candidates.map(c=>[key(c),c])),seen=new Set(),units=new Map(),matches=[],withheld={};
 const counts={listed:source.participants.length,starterSlots:0,substitutes:0,exactIds:0,starterExactIds:0,unmapped:0,starterCandidates:0,defensiveStarterCandidates:0,substituteCandidates:0,listedCandidates:0,substitutesComplete:source.substitutesComplete};
 for(const p of source.participants){
  if(![game.home,game.away].includes(p.team)||!canon(p.name)||!/^\d{1,2}$/.test(p.jersey)||!['defense','offense','substitute'].includes(p.role))throw Error('PARTICIPATION_ROW_SCOPE');
  const pk=JSON.stringify([p.team,canon(p.name)]);if(seen.has(pk))throw Error('PARTICIPANT_DUPLICATE');seen.add(pk);
  if(p.role==='substitute')counts.substitutes++;else{counts.starterSlots++;const k=p.team+'|'+p.role;units.set(k,(units.get(k)??0)+1);}
  const v=identity(p,game,ids,rows);
  if(!['SAME_GAME_NORMALIZED_EXACT','SAME_GAME_NORMALIZED_PROVIDER_ALIAS'].includes(v.status)){counts.unmapped++;withheld[v.status]=(withheld[v.status]??0)+1;continue;}
  const id=ids.find(x=>x.team===p.team&&x.names.has(canon(p.name))&&x.jerseys.size===1&&x.jerseys.has(Number(p.jersey)));
  const r=rows.find(x=>x.team===p.team&&x.playerId===id?.id);if(!r)throw Error('PARTICIPANT_ID_JOIN');
  counts.exactIds++;if(p.role!=='substitute')counts.starterExactIds++;
  const c=byKey.get(key(r));if(!c)continue;
  counts.listedCandidates++;if(p.role==='substitute')counts.substituteCandidates++;else counts.starterCandidates++;
  if(p.role==='defense')counts.defensiveStarterCandidates++;
  matches.push({...c,participationRole:p.role,positiveDefenseAction:positive(r)});
 }
 if(units.size!==4||[...units.values()].some(n=>n!==11)||counts.starterSlots!==44)throw Error('STARTER_COUNT_CONFLICT');
 if(new Set(matches.map(key)).size!==matches.length)throw Error('CANDIDATE_PARTICIPATION_DUPLICATE');
 return {counts:{...counts,candidateRows:candidates.length,candidatesNotListedOrUnmapped:candidates.length-counts.listedCandidates},matches,withheld};
}
function recoveries(game,raw,rows,candidates){
 const ts=sourceTeamStats(raw,game);if(!ts)throw Error('TEAM_STAT_CROSS_REFERENCE_MISSING');
 const byKey=new Map(rows.map(r=>[key(r),r])),report=[];
 for(const [team,opp] of [[game.home,game.away],[game.away,game.home]]){
  const c=candidates.filter(r=>r.team===team),lost=ts.teams[opp]?.['Team fumbles lost'];
  const valid=Number.isSafeInteger(lost)&&lost>=0,sum=c.reduce((n,r)=>n+r.defensiveRecoveries,0);
  const alreadyExplicit=c.filter(r=>Object.hasOwn(byKey.get(key(r))?.stats??{},'Fumbles Recovered')&&byKey.get(key(r)).stats['Fumbles Recovered']===r.defensiveRecoveries).length;
  const zeroOpponentLostRows=valid&&lost===0?c.filter(r=>r.defensiveRecoveries===0).length:0;
  report.push({team,opponentLost:valid?lost:null,candidateSum:sum,status:!valid?'MISSING_TEAM_LOST':sum===lost?'TEAM_TOTAL_MATCH':sum>lost?'CANDIDATE_SUM_EXCEEDS_OPPONENT_LOST':'UNEXPLAINED_OPPONENT_LOST',alreadyExplicit,zeroOpponentLostRows});
 }
 // Team totals cannot identify every recovering player or decide market grading.
 return report;
}
function eventSchema(raw){
 const rawPlays=[...(Array.isArray(raw.plays)?raw.plays:[]),...(Array.isArray(raw.drives?.previous)?raw.drives.previous:[]).flatMap(d=>Array.isArray(d.plays)?d.plays:[])];
 const seen=new Set();let plays=0,fumbles=0,recoveryText=0,structuredParticipants=0;
 for(const p of rawPlays){if(typeof p.id!=='string'||!p.id||seen.has(p.id))continue;seen.add(p.id);plays++;const t=typeof p.text==='string'?p.text:'';
  if(!/\bfumbl(?:e|ed|es)\b/i.test(t)&&!/\bfumble\b/i.test(p.type?.text??''))continue;fumbles++;if(/\brecover(?:ed|s|y)\b/i.test(t))recoveryText++;if(Array.isArray(p.participants)&&p.participants.some(x=>/^\d+$/.test(x.athlete?.id??'')))structuredParticipants++;
 }
 return {plays,fumbles,recoveryText,structuredParticipants};
}
function run(a,p,input,scope){
 if(!Array.isArray(input)||input.length!==scope.length||new Set(input.map(x=>x.gameId)).size!==input.length)throw Error('PARTICIPATION_RESULT_SCOPE');
 const matches=[],failures=[],byGame=[],recoveryStates={},eventCounts={plays:0,fumbles:0,recoveryText:0,structuredParticipants:0},totals={};
 for(const s of scope){
  const {g,raw,rows}=archiveGame(a,s.gameId),c=p.candidateRows.filter(r=>r.gameId===g.id),x=input.find(x=>x.gameId===g.id);if(!x)throw Error('MISSING_RESULT');
  for(const r of recoveries(g,raw,rows,c)){
   recoveryStates[r.status]=(recoveryStates[r.status]??0)+1;
   totals.explicitRecoveryMatches=(totals.explicitRecoveryMatches??0)+r.alreadyExplicit;
   totals.zeroOpponentLostRows=(totals.zeroOpponentLostRows??0)+r.zeroOpponentLostRows;
  }
  const e=eventSchema(raw);for(const k of Object.keys(e))eventCounts[k]+=e[k];
  if(x.error){failures.push({gameId:g.id,date:g.date,reason:x.error});continue;}
  try{
   const q=participation(g,raw,rows,c,x);matches.push(...q.matches);
   for(const [k,v] of Object.entries(q.counts))if(Number.isSafeInteger(v))totals[k]=(totals[k]??0)+v;
   byGame.push({gameId:g.id,date:g.date,...q.counts,withheld:q.withheld,substituteWithheldReason:x.substituteWithheldReason??null});
  }catch(e){failures.push({gameId:g.id,date:g.date,reason:e.message});}
 }
 const starters=matches.filter(r=>r.participationRole==='defense'),listedPositive=matches.filter(r=>r.positiveDefenseAction);
 return {report:{contract:'ncaaf-school-participation-gamebook-v1',verifiedCandidateGames:p.reports.length,candidateRows:p.candidateRows.length,schoolRequests:scope.length,parsedGameReports:byGame.length,completePublishedLists:byGame.filter(x=>x.substitutesComplete).length,fullyMappedListedGameReports:byGame.filter(x=>x.substitutesComplete&&x.unmapped===0).length,totals,failures,byGame,defensiveStarterCoverage:candidateCoverage(starters),listedPositiveCoverage:candidateCoverage(listedPositive),recoveryStates,eventCounts,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,cfbdRequests:0,oddsRequests:0,publicEspnRequests:0},matches};
}
if(require.main===module){try{
 const a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v19.json','utf8')),scope=plan(a,p);
 if(process.argv[2]==='plan'){fs.writeFileSync(process.argv[3],JSON.stringify(scope));console.log('NCAAF_PARTICIPATION_PLAN',JSON.stringify({games:scope.length}));}
 else if(process.argv[2]==='audit'){
  const q=run(a,p,JSON.parse(fs.readFileSync(process.argv[3],'utf8')),scope),dest='.ncaaf-school-evidence/participation-gamebook-v1.json';
  const {byGame,...summary}=q.report;console.log('NCAAF_PARTICIPATION_GATE',JSON.stringify(summary));
  fs.writeFileSync(dest,JSON.stringify(q));
 }else throw Error('UNKNOWN_COMMAND');
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={loadAll,plan,archiveGame,participation,recoveries,eventSchema};
