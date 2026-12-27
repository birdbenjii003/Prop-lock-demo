'use strict';
// Season-scoped provider jersey metadata correction, not a global jersey rewrite.
const fs=require('node:fs'),path=require('node:path');
const {sources,readSource,resolveSeason}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const {manifest,extension,audit}=require('./prop-lock-ncaaf-school-snap-chart-v3.cjs');
const {recover,schoolKey}=require('./prop-lock-ncaaf-school-snap-chart-v4.cjs');
const {supplementRows}=require('./prop-lock-ncaaf-school-snap-chart-v5.cjs');
const {finalConflict,pendingGroups}=require('./prop-lock-ncaaf-school-snap-chart-v6.cjs');
const jerseyEvidence={
 year:2024,team:'228',name:'Ronan Hanafin',normalizedName:'ronanhanafin',id:'4917980',
 providerJersey:15,schoolJersey:16,
 historicalRoster:'https://data.clemsontigers.com/pdf/football/2024-25/ClemsonRoster.pdf#page=1',
 historicalProfile:'https://clemsontigers.com/sports/football/roster/season/2024/player/ronan-hanafin',
 actualGameBooks:['https://storage.googleapis.com/clemsontigers-com/2024/09/CU240907-1.pdf#page=5','https://storage.googleapis.com/clemsontigers-com/2024/09/CU240928-2.pdf#page=4'],
 previousSeasonRoster:'https://clemsontigers.com/sports/football/roster/season/2023'
};
function recoverHistoricalJersey(o,g,local,season,failed){
 const earlier=recover(o,g,local,season,failed);if(earlier)return earlier;
 const e=jerseyEvidence;
 if(!['SAME_GAME_CONTRADICTION','SEASON_JERSEY_CONFLICT'].includes(failed.status)||o.name!==e.name||o.jersey!==e.schoolJersey||!g.date.startsWith(e.year+'-'))return null;
 const same=x=>x.names.has(e.normalizedName),scope=season.filter(x=>same(x)||x.id===e.id),own=local.filter(x=>same(x)||x.id===e.id);
 // Only the explicitly verified historical player can be corrected; DNP and ambiguous IDs remain blocked.
 const valid=x=>x.id===e.id&&x.team===e.team&&same(x)&&x.jerseys.size===1&&x.jerseys.has(e.providerJersey);
 if(!scope.length||scope.some(x=>!valid(x))||own.length>1||own.some(x=>!valid(x)||x.notPlayed))return null;
 const translate=x=>valid(x)?{...x,jerseys:new Set([e.schoolJersey])}:x;
 const q=resolveSeason(o,g,local.map(translate),season.map(translate));
 if(q.playerKey!=='ncaaf:espn:'+e.id)return null;
 return {...q,identityPolicy:'EXPLICIT_HISTORICAL_JERSEY_CORRECTION',identityEvidence:e,providerJerseyUnmodified:true};
}
function run(){
 const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{normalize}=require('./ncaaf-stat-foundation.cjs'),dir='.ncaaf-snap-chart-input-v3';
 const base=supplementRows(sources.map(s=>readSource(path.join(dir,'school-'+s.year+'.pdf'),s)));
 const parsed=finalConflict(base.parsed,base.proof);
 const extra=manifest.map(m=>extension(JSON.parse(fs.readFileSync(path.join(dir,'game-'+m[0]+'.json'))),m,normalize));
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v6.json','utf8'));
 const q=audit({archives:loadAll(),gameReader:archiveGame,extra,parsed,indexGame,previous,recovery:recoverHistoricalJersey,expected:{2024:378,2025:335}});
 function getProof(r){const year=Number(r.date.slice(0,4)),i=sources.find(s=>s.year===year).games.findIndex(g=>year+'-'+g[1]===r.date);return base.proof.get(JSON.stringify([year,i,r.jersey,r.name]))??null;}
 const rows=q.rows.map(r=>({...r,sourceReconciliation:getProof(r)})),schoolOnly=q.pending.map(r=>({...r,schoolPlayerKey:schoolKey(r.date.slice(0,4),r),playerKey:null,eligibleForCalibration:false,sourceReconciliation:getProof(r)}));
 if(q.report.missingPrior.length||q.report.priorLinkRetained!==previous.rows.length||rows.length+schoolOnly.length!==713||[...rows,...schoolOnly].filter(r=>r.sourceReconciliation).length!==22)throw Error('FINAL_SOURCE_REGRESSION');
 const resolved=[...rows,...schoolOnly].filter(r=>r.sourceReconciliation?.method==='SCHOOL_DEFENSIVE_CUMULATIVE_DELTA_AND_GAME_CHART');if(resolved.length!==1)throw Error('FINAL_CASE_MISSING');
 const recovered=rows.filter(r=>r.identityPolicy==='EXPLICIT_HISTORICAL_JERSEY_CORRECTION');if(recovered.length!==10||recovered.some(r=>r.playerKey!=='ncaaf:espn:4917980'))throw Error('HISTORICAL_JERSEY_RECOVERY_COUNT');
 const report={...q.report,historicalJerseyRecovered:recovered.length,contract:'ncaaf-school-snap-chart-v7',sourceReconciled:22,gameSpecificOrExplicitSupplement:14,seasonTotalOnly:8,sourceConflicts:0,independentDisagreements:1,schoolEvidenceRows:713,schoolOnlyRows:schoolOnly.length,schoolRequests:0,espnRequests:0};
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v7.json',JSON.stringify({report,rows,schoolOnly,sourceConflicts:[]}));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V7',JSON.stringify(report));console.log('NCAAF_SCHOOL_SNAP_JERSEY_RECOVERY_V7',JSON.stringify(recovered));console.log('NCAAF_SCHOOL_SNAP_PENDING_GROUPS_V7',JSON.stringify(pendingGroups(q.pending)));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={recoverHistoricalJersey,jerseyEvidence};
