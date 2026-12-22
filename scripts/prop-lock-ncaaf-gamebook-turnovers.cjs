'use strict';
// Independently published explicit defense observations, not full player
// participation. Keep defensive fumble recoveries distinct from all fumbles.
const fs=require('node:fs'),path=require('node:path');
const {indexGame,identity}=require('./prop-lock-ncaaf-school-identity.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {DATES}=require('./prop-lock-ncaaf-season-expansion.cjs'),{ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const fields={interceptions:'Defensive Interceptions',interceptionYards:'Interception Yards',defensiveRecoveries:'Fumbles Recovered'};
const canon=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
function audit(game,raw,rows,source){
 const teams=[game.home,game.away],scores=raw.header.competitions[0].competitors;
 if(source.date!==game.date||Object.keys(source.scores).length!==2||teams.some(t=>!Object.hasOwn(source.scores,t)||Number(scores.find(x=>x.team.id===t)?.score)!==source.scores[t]))throw Error('GAMEBOOK_GAME_IDENTITY');
 const teamStats=sourceTeamStats(raw,game);
 if(!teamStats)throw Error('TEAM_STAT_CROSS_REFERENCE_MISSING');
 const records=indexGame(game,raw);
 const result={gameId:game.id,date:game.date,explicitDefenders:source.rows.length,identityMatched:0,identityWithheld:{},stats:Object.fromEntries(Object.keys(fields).map(k=>[k,{explicitZero:0,explicitNonzero:0,existingMatch:0,existingConflict:0,missingCandidate:0}])),reciprocalInterceptionTotals:0,zeroInterceptionTdBoundCandidates:0};
 for(const t of teams){
  const opp=teams.find(x=>x!==t),tot=source.totals[t];if(!tot||!Number.isSafeInteger(tot.interceptions))throw Error('GAMEBOOK_TOTAL_MISSING');
  if(tot.interceptions!==teamStats.teams[opp]?.['Team interceptions thrown'])throw Error('CROSS_SOURCE_INTERCEPTION_TOTAL_CONFLICT');
  result.reciprocalInterceptionTotals++;
 }
 for(const p of source.rows){
  const i=identity(p,game,records,rows);if(!['SAME_GAME_NORMALIZED_EXACT','SAME_GAME_NORMALIZED_PROVIDER_ALIAS'].includes(i.status)){result.identityWithheld[i.status]=(result.identityWithheld[i.status]??0)+1;continue;}
  const rr=records.find(r=>r.team===p.team&&r.names.has(canon(p.name))&&r.jerseys.size===1&&r.jerseys.has(Number(p.jersey)));
  const row=rows.find(r=>r.team===p.team&&r.playerId===rr?.id);if(!row)throw Error('NORMALIZED_ID_JOIN_CONFLICT');
  result.identityMatched++;
  for(const [k,stat] of Object.entries(fields)){
   const v=p.stats[k];if(!Number.isSafeInteger(v)||(k!=='interceptionYards'&&v<0))throw Error('GAMEBOOK_VALUE_INVALID');
   const count=result.stats[k];count[v===0?'explicitZero':'explicitNonzero']++;
   if(!Object.hasOwn(row.stats,stat))count.missingCandidate++;else if(row.stats[stat]===v)count.existingMatch++;else count.existingConflict++;
  }
  if(p.stats.interceptions===0&&!Object.hasOwn(row.stats,'Interception TDs'))result.zeroInterceptionTdBoundCandidates++;
 }
 return result;
}
function run(source){
 if(!Array.isArray(source)||source.length!==2||new Set(source.map(x=>x.date)).size!==2)throw Error('TWO_GAMEBOOKS_REQUIRED');
 const results=[];
 for(const q of source){
  const year=Number(q.date.slice(0,4));if(![2024,2025].includes(year))throw Error('SEASON_SCOPE');
  const dir=year===2024?'.ncaaf-history-2024':'.ncaaf-source-cache',a=loadNormalized({dir,dates:year===2024?DATES:ALL});validateSeason(a,year);assertFiles(dir,a);
  if(a.games.length!==(year===2024?632:689))throw Error('LATEST_ARCHIVE_REQUIRED');
  const g=a.games.filter(g=>g.date===q.date&&Object.hasOwn(q.scores,g.home)&&Object.hasOwn(q.scores,g.away));if(g.length!==1)throw Error('GAMEBOOK_GAME_NOT_RETAINED');
  results.push(audit(g[0],JSON.parse(fs.readFileSync(path.join(dir,'game-'+g[0].id+'.json'),'utf8')),a.rows.filter(r=>r.gameId===g[0].id),q));
 }
 return {contract:'ncaaf-gamebook-turnovers-v1',results,schoolPdfRequests:2,cfbdRequests:0,oddsRequests:0,verifiedOutcomesAdded:0,missingValuesInferred:false,fullFumbleRecoverySemanticsVerified:false,completeParticipationVerified:false,calibrationVerified:false,projection_enabled:false};
}
if(require.main===module){try{const report=run(JSON.parse(fs.readFileSync(process.argv[2],'utf8'))),dest='.ncaaf-school-evidence/gamebook-turnovers-v1.json';fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(report));console.log('NCAAF_GAMEBOOK_TURNOVERS',JSON.stringify(report));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={audit};
