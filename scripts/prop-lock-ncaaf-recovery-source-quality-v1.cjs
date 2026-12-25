'use strict';
// Source quality is field-specific. A team-total pass never authorizes individual forecasts.
const fs=require('node:fs'),path=require('node:path');
const {loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),count=x=>Number.isSafeInteger(x)&&x>=0;
const key=r=>r.gameId+'|'+r.team+'|'+r.playerKey;
const required=Object.freeze(['gameIdentity','bothTeamTotals','playerIdentity','individualRecoveryDefinition','recoveryCompleteness','participationCompleteness','historicalContinuity']);
function gate(pilot,expected){
 if(!Array.isArray(pilot)||!Array.isArray(expected)||expected.length!==6||new Set(expected.map(x=>x.gameId)).size!==6||[2024,2025].some(y=>expected.filter(x=>x.year===y).length!==3))throw Error('PILOT_SCOPE');
 const ids=new Set(expected.map(x=>x.gameId));if(pilot.some(p=>!ids.has(p.gameId))||new Set(pilot.map(p=>p.gameId)).size!==pilot.length)throw Error('PILOT_IDENTITY');
 const rows=expected.map(e=>{const p=pilot.find(x=>x.gameId===e.gameId);if(!p)return {gameId:e.gameId,status:'NOT_CHECKED',fields:Object.fromEntries(required.map(k=>[k,'UNKNOWN']))};if(typeof p.source!=='string'||!p.source.startsWith('https://')||p.year!==e.year||Object.keys(p.fields??{}).some(k=>!required.includes(k))||required.some(k=>!['PASS','FAIL','UNKNOWN'].includes(p.fields[k])))throw Error('PILOT_EVIDENCE_SCHEMA');return {gameId:p.gameId,source:p.source,fields:p.fields,status:required.every(k=>p.fields[k]==='PASS')?'ALL_FIELDS_PASS':'INCOMPLETE'};});
 const fields=Object.fromEntries(required.map(k=>[k,{pass:rows.filter(r=>r.fields[k]==='PASS').length,fail:rows.filter(r=>r.fields[k]==='FAIL').length,unknown:rows.filter(r=>r.fields[k]==='UNKNOWN').length}]));
 // No bulk source authorization on a tiny pilot; passing lets the next limited review be considered.
 return {rows,fields,teamTotalsPilotReady:fields.gameIdentity.pass===6&&fields.bothTeamTotals.pass===6,individualPilotReady:rows.every(r=>r.status==='ALL_FIELDS_PASS'),bulkCollectionAuthorized:false,projection_enabled:false};
}
function select(details,a,limit=3){
 const result=[];for(const year of [2024,2025]){const d=details.filter(r=>r.year===year&&r.rootReason==='MISSING_VALIDATED_OWN_TEAM_FUMBLE_TOTAL'),by=new Map();for(const r of d){const g=by.get(r.gameId)??[];g.push(r);by.set(r.gameId,g);}
 const games=a[year].games,rows=a[year].rows,labels=new Map();for(const r of rows)labels.set(key(r),r.name);
 const ranked=[...by].map(([id,rs])=>({g:games.find(g=>g.id===id),rs,teams:new Set(rs.map(r=>r.team))})).filter(x=>x.g).sort((a,b)=>b.teams.size-a.teams.size||b.rs.length-a.rs.length||a.g.date.localeCompare(b.g.date)||a.g.id.localeCompare(b.g.id)),used=new Set();
 // Fix the pilot before searching: distinct teams/games, 3 per season, focus on missing total evidence.
 for(const v of ranked){const g=v.g;if([g.home,g.away].some(t=>used.has(t)))continue;const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':a[year].dir,raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),ts=sourceTeamStats(raw,g);if(!ts||[g.home,g.away].some(t=>!count(ts.teams[t]?.['Team fumbles lost'])))continue;const c=raw.header.competitions[0].competitors;
  const teams=c.map(t=>({id:t.team.id,name:t.team.displayName,score:Number(t.score),lost:ts.teams[t.team.id]['Team fumbles lost']}));if(teams.length!==2||teams.some(t=>!t.name||!count(t.score)))continue;
  result.push({year,gameId:g.id,date:g.date,teams,excludedPositiveRows:v.rs.length,affectedPlayers:v.rs.map(r=>({team:r.team,playerKey:r.playerKey,name:labels.get(key(r))??null,reportedRecoveries:r.reportedValue})),selection:'MISSING_TEAM_TOTAL_SOURCE_QUALITY_ONLY'});[g.home,g.away].forEach(t=>used.add(t));if(result.filter(x=>x.year===year).length===limit)break;
 }
 }
 return result;
}
function run(){
 const a=loadAll(),inv=read('recovery-evidence-inventory-v1'),ex=read('recovery-exclusion-audit-v1');
 if(ex.report.canonicalScopesChanged!==0||ex.details.length!==1078||inv.results.reduce((n,r)=>n+r.archiveGames,0)!==1322)throw Error('FROZEN_SCOPE');
 const sources=inv.results.map(r=>{const e=ex.report.results.find(x=>x.year===r.year);return {year:r.year,archiveGames:r.archiveGames,espnBox:{recordedPositiveRecoveryRows:r.explicitBoxPositiveRows,recordedZeroRecoveryRows:r.explicitBoxZeroRows,fullRecoveryProofPositiveRows:r.proofPositiveRows,sourceRole:'OBSERVED_VALUES_NOT_COMPLETE_COHORT'},officialTeamTotals:{excludedPositiveWithValidatedOwnTotal:e.sourceStates.OWN_TOTAL_AVAILABLE,excludedPositiveMissingValidatedOwnTotal:e.sourceStates.OWN_TOTAL_MISSING,sourceRole:'TEAM_RECONCILIATION_NOT_PLAYER_IDENTITY'},schoolGamebook:{matchedParticipationGames:r.knownParticipationMatchGames,matchedParticipationRows:r.knownParticipationMatchRows,excludedPositiveMissingExactSchoolRowAmongChecked:e.individualEvidence.NO_EXACT_SCHOOL_PLAYER_RECOVERY_ROW??0,sourceRole:'PLAYER_AND_PARTICIPATION_EVIDENCE_NOT_COMPLETE_ALL_RECOVERIES'},playByPlay:{gamesWithPlays:r.gamesWithPlays,fumbleTextMentions:r.rawPlaySignals.fumbleMentions,structuredRecovererRole:r.rawPlaySignals.structuredRecovererRole,sourceRole:'TEXT_WITNESS_REQUIRES_EXACT_IDENTITY'},usage:{recordedSnapRows:r.playerRowsWithRecordedSnaps,sourceRole:'NOT_AVAILABLE_IN_RETAINED_NORMALIZATION'}};});
 const sample=select(ex.details,a);const readiness=gate([],sample);
 const report={contract:'ncaaf-recovery-source-quality-v1',sources,sample,readiness,sourceRequests:0,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,calibrationVerified:false,projection_enabled:false,collectionPolicy:{maxPilotGames:6,schoolSourcesFirst:true,noPaidUpgrade:true,stopOnUnresolvedConflict:true,reuseSameGameForAllRequiredFields:true,expandOnlyAfterFieldSpecificPilotReview:true,doNotSelectTrainingOrEvaluationPopulationFromPositiveOutcomes:true},limitations:['Pilot selections are diagnostic source checks, not a representative prediction evaluation.','Game-level and player-level source fields are scored separately; unknown fields must not be treated as zero.','Historical continuity requires more than a single game, so pilot full readiness cannot be asserted from a box score alone.']};fs.writeFileSync('.ncaaf-school-evidence/recovery-source-quality-v1.json',JSON.stringify(report));console.log('NCAAF_RECOVERY_SOURCE_QUALITY_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={gate,required};
