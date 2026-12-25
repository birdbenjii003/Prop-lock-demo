'use strict';
// Manually transcribed official full-game defensive tables and team lost-fumble totals.
// A targeted, retrospective diagnostic only; no canonical outcomes or flags are modified.
const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs'),{overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs'),{buildCases}=require('./prop-lock-multisport-calibration.cjs'),{diagnostic}=require('./prop-lock-ncaaf-recovery-rare-event-v1.cjs');
const manifest=require('./prop-lock-ncaaf-opponent-recovery-corroboration-v1.json');
const f='Fumbles Recovered',key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),canon=x=>String(x).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''),valid=x=>Number.isSafeInteger(x)&&x>=0,read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
function verifySide(team,source,opponentLost,rows,ids,side){
 if(!valid(opponentLost)||!valid(source.total)||source.total!==opponentLost||!Array.isArray(source.players)||source.players.some(p=>!valid(p.value)||!p.value||!Number.isInteger(p.jersey)||p.jersey<0||p.jersey>99)||source.players.reduce((a,p)=>a+p.value,0)!==source.total)return 'SOURCE_BUDGET_CONFLICT';
 if(side?.status!=='OPPONENT_BUDGET_EXHAUSTED'||side.budget!==opponentLost||side.teamOnly!==0||side.rawSum!==source.total)return 'ARCHIVE_BUDGET_CONFLICT';
 const raw=rows.filter(r=>r.team===team&&r.stats[f]>0),matches=new Set();
 for(const p of source.players){
  const names=[canon(p.name),...(p.alias&&p.aliasUrl?[canon(p.alias)]:[])],found=ids.filter(r=>r.team===team&&names.some(n=>r.names.has(n))&&r.jerseys.size===1&&r.jerseys.has(p.jersey)&&!r.notPlayed);
  if(found.length!==1)return 'PLAYER_IDENTITY_UNVERIFIED';
  const a=raw.filter(r=>r.playerId===found[0].id&&r.stats[f]===p.value);
  if(a.length!==1||matches.has(key(a[0])))return 'PLAYER_VALUE_CONFLICT';
  matches.add(key(a[0]));
 }
 if(matches.size!==raw.length)return 'POSITIVE_SET_CONFLICT';
 return 'CORROBORATED_OPPONENT_BUDGET';
}
function bench(a,proofs){const cases=[2024,2025].map(y=>buildCases('NCAAF',{rows:overlay(a[y].rows,proofs.filter(r=>r.date.startsWith(String(y))))}).cases.filter(r=>r.stat===f));return {byYear:cases.map((c,i)=>({year:2024+i,cases:c.length,positiveCases:c.filter(r=>r.actual>0).length,games:new Set(c.map(r=>r.game)).size,players:new Set(c.map(r=>r.playerKey)).size})),rareEvent:diagnostic(...cases)};}
function run(){const a=loadAll(),s=read('opponent-recovery-shadow-v1'),p=read('opponent-recovery-target-v1');if(s.proofs.length!==87871||s.corroboratedProofs.length!==9913||p.baselinePositiveCases!==14||p.targets.length!==5||manifest.length!==5||new Set(manifest.map(m=>m.gameId)).size!==5)throw Error('SCOPE_DRIFT');
 const known=new Set(s.corroboratedProofs.map(key)),added=[],results=[];
 for(const m of manifest){
  if(!p.targets.some(t=>t.gameId===m.gameId)||new URL(m.url).protocol!=='https:')throw Error('TARGET_SCOPE');
  const {g,raw,rows}=archiveGame(a,m.gameId),teams=[g.home,g.away],totals=sourceTeamStats(raw,g),ids=indexGame(g,raw);
  if(g.date!==m.date||teams.some(t=>Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t)?.score)!==m.scores[t]||totals?.teams[t]?.['Team fumbles lost']!==m.lost[t]))throw Error('GAME_OR_LOSS_CONFLICT:'+g.id);
  for(const team of teams){
   const opp=teams.find(t=>t!==team),side=s.sideReports.find(r=>r.gameId===g.id&&r.team===team),status=verifySide(team,m.defense[team],m.lost[opp],rows,ids,side);
   const candidates=s.proofs.filter(r=>r.gameId===g.id&&r.team===team&&!known.has(key(r)));
   const accepted=status==='CORROBORATED_OPPONENT_BUDGET'?candidates:[];
   for(const r of accepted){known.add(key(r));added.push(r);}
   results.push({gameId:g.id,team,status,sourceTotal:m.defense[team].total,addedProofRows:accepted.length,withheldProofRows:candidates.length-accepted.length,positiveAdded:accepted.filter(r=>r.value>0).length});
  }
 }
 const before=bench(a,s.corroboratedProofs),after=bench(a,[...s.corroboratedProofs,...added]);if(before.byYear[1].positiveCases!==14)throw Error('BASELINE_DRIFT');
 const report={contract:'ncaaf-opponent-recovery-corroboration-v1',results,before,after,addedProofRows:added.length,addedPositiveProofRows:added.filter(r=>r.value>0).length,canonicalArchiveBenchmark:p.canonicalArchiveBenchmark,remainingPositiveCases:Math.max(0,20-after.byYear[1].positiveCases),schoolGamebooksReviewed:5,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,projection_enabled:false,calibrationVerified:false,limitations:['Manually reviewed full-game source totals, exact positive identities and already retained archive participation; no new player participation or canonical outcomes established.','Outcome-targeted retrospective selection is not representative holdout evidence.','Opponent-only recovery shadow is not the canonical recovery definition.']};
 fs.writeFileSync('.ncaaf-school-evidence/opponent-recovery-corroboration-v1.json',JSON.stringify({report,addedProofs:added}));console.log('NCAAF_OPPONENT_RECOVERY_CORROBORATION_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={verifySide};
