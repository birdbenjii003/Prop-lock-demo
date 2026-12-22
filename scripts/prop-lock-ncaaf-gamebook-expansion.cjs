'use strict';
const fs=require('node:fs'),path=require('node:path');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs');
const {indexGame,identity}=require('./prop-lock-ncaaf-school-identity.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {DATES}=require('./prop-lock-ncaaf-season-expansion.cjs'),{ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const samples=require('./prop-lock-ncaaf-gamebook-expansion.json');
const canon=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const accepted=['SAME_GAME_NORMALIZED_EXACT','SAME_GAME_NORMALIZED_PROVIDER_ALIAS'];
function loadArchives(){
 const r={};for(const year of [2024,2025]){
  const dir=year===2024?'.ncaaf-history-2024':'.ncaaf-source-cache',a=loadNormalized({dir,dates:year===2024?DATES:ALL});
  validateSeason(a,year);assertFiles(dir,a);if(a.games.length!==(year===2024?632:689))throw Error('LATEST_ARCHIVE_REQUIRED');r[year]={...a,dir};
 }return r;
}
function matchSample(s,archive){
 const teams=Object.values(s.teams);if(teams.length!==2||new Set(teams).size!==2)throw Error('MANIFEST_TEAM_SCOPE');
 const games=archive.games.filter(g=>g.date===s.date&&teams.includes(g.home)&&teams.includes(g.away));
 if(games.length===0)return null;if(games.length!==1)throw Error('MANIFEST_GAME_AMBIGUOUS');
 const g=games[0],raw=JSON.parse(fs.readFileSync(path.join(archive.dir,'game-'+g.id+'.json'),'utf8'));
 for(const [name,team] of Object.entries(s.teams)){const c=raw.header.competitions[0].competitors.find(x=>x.team.id===team);if(!c||Number(c.score)!==s.scores[name])throw Error('MANIFEST_ARCHIVE_SCORE_CONFLICT');}
 return {g,raw,rows:archive.rows.filter(r=>r.gameId===g.id)};
}
function plan(archives,manifest=samples){
 if(manifest.length!==8||new Set(manifest.map(s=>s.url)).size!==8)throw Error('MANIFEST_SCOPE');
 const eligible=[],withheld=[];for(const s of manifest){
  const u=new URL(s.url);if(u.protocol!=='https:'||!['rolltide.com','soonersports.com'].includes(u.hostname))throw Error('NON_SCHOOL_URL');
  const a=archives[Number(s.date.slice(0,4))];const match=matchSample(s,a);
  if(match)eligible.push({...s,gameId:match.g.id});else withheld.push({date:s.date,teams:Object.values(s.teams),reason:'GAME_NOT_RETAINED'});
 }if(new Set(eligible.map(x=>x.gameId)).size!==eligible.length)throw Error('DUPLICATE_GAME');
 return {eligible,withheld};
}
function candidates(g,raw,rows,source,report){
 if(Object.values(report.stats).some(s=>s.existingConflict>0))return [];
 const records=indexGame(g,raw),out=[],seen=new Set();
 for(const p of source.rows){
  if(!accepted.includes(identity(p,g,records,rows).status))continue;
  const record=records.find(r=>r.team===p.team&&r.names.has(canon(p.name))&&r.jerseys.size===1&&r.jerseys.has(Number(p.jersey)));
  const row=rows.find(r=>r.team===p.team&&r.playerId===record?.id);
  if(!row||seen.has(row.playerId))throw Error('CANDIDATE_JOIN_CONFLICT');seen.add(row.playerId);
  // Explicit source values, not a replacement outcome or a player participation claim.
  out.push({gameId:g.id,date:g.date,team:row.team,playerKey:row.playerKey,interceptions:p.stats.interceptions,interceptionYards:p.stats.interceptionYards,defensiveRecoveries:p.stats.defensiveRecoveries});
 }
 if(out.length!==report.identityMatched)throw Error('CANDIDATE_COUNT_CONFLICT');
 return out;
}
function histories(rows){
 const by=new Map();for(const r of rows){const k=JSON.stringify([r.team,r.playerKey]);const set=by.get(k)??new Set();set.add(r.date);by.set(k,set);}
 return {playerTeamHistories:by.size,atLeastSixDates:[...by.values()].filter(x=>x.size>=6).length,fivePriorCandidateCases:[...by.values()].reduce((n,x)=>n+Math.max(x.size-5,0),0)};
}
function run(archives,input,manifest=samples){
 const p=plan(archives,manifest);if(!Array.isArray(input)||input.length!==p.eligible.length||new Set(input.map(x=>x.gameId)).size!==input.length)throw Error('REQUEST_RESULTS_SCOPE');
 const reports=[],candidateRows=[],failures=[...p.withheld];
 for(const s of p.eligible){
  const x=input.find(r=>r.gameId===s.gameId);if(!x)throw Error('RESULT_MISSING');
  if(x.error){failures.push({gameId:s.gameId,date:s.date,reason:x.error});continue;}
  const {g,raw,rows}=matchSample(s,archives[Number(s.date.slice(0,4))]);
  try{const report=audit(g,raw,rows,x.source);const c=candidates(g,raw,rows,x.source,report);reports.push({...report,candidateRows:c.length});candidateRows.push(...c);}
  catch(e){failures.push({gameId:g.id,date:g.date,reason:e.message});}
 }
 const byYear=[2024,2025].map(year=>{const a=reports.filter(r=>r.date.startsWith(String(year))),c=candidateRows.filter(r=>r.date.startsWith(String(year)));return {year,verifiedGames:a.length,matchedPlayers:a.reduce((n,r)=>n+r.identityMatched,0),candidateRows:c.length,...histories(c)};});
 const report={contract:'ncaaf-gamebook-expansion-v1',planned:manifest.length,schoolPdfRequests:p.eligible.length,cfbdRequests:0,oddsRequests:0,reports,failures,byYear,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false};
 return {report,candidateRows};
}
if(require.main===module){try{const a=loadArchives();if(process.argv[2]==='plan'){const p=plan(a);fs.writeFileSync(process.argv[3],JSON.stringify(p.eligible));console.log('NCAAF_GAMEBOOK_EXPANSION_PLAN',JSON.stringify({eligible:p.eligible.length,withheld:p.withheld}));}
 else {const q=run(a,JSON.parse(fs.readFileSync(process.argv[3],'utf8'))),dest='.ncaaf-school-evidence/gamebook-expansion-v1.json';fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(q));console.log('NCAAF_GAMEBOOK_EXPANSION',JSON.stringify(q.report));if(q.report.byYear.some(y=>!y.verifiedGames))throw Error('ONE_OR_MORE_SEASONS_UNVERIFIED');}}
 catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={histories,candidates,loadArchives,matchSample,plan,run};
