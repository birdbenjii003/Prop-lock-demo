'use strict';
// Reconcile the school-reported defensive count, not the independent PFF count.
const fs=require('node:fs'),path=require('node:path');
const {sources,readSource}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const {manifest,extension,audit}=require('./prop-lock-ncaaf-school-snap-chart-v3.cjs');
const {recover,schoolKey}=require('./prop-lock-ncaaf-school-snap-chart-v4.cjs');
const {supplementRows}=require('./prop-lock-ncaaf-school-snap-chart-v5.cjs');
const sourceBefore='https://data.clemsontigers.com/pdf/football/2025-26/Notes/2025-04-Syracuse.pdf#page=38';
const sourceAfter='https://data.clemsontigers.com/pdf/football/2025-26/Notes/2025-05-UNC.pdf#page=39';
const sourceLater='https://data.clemsontigers.com/pdf/football/2025-26/Notes/2025-12-SouthCarolina.pdf#page=49';
const independentSource='https://www.theclemsoninsider.com/2025/09/22/snap-counts-pff-grades-from-clemsons-loss-to-syracuse/';
function finalConflict(parsed,proof){
 const p=parsed.find(x=>x.year===2025),r=p?.withheld?.[0];
 if(parsed.reduce((s,x)=>s+x.withheld.length,0)!==1||r?.name!=='Wade Woodaz'||r.jersey!==17||r.gameIndex!==3||r.snaps!==65||r.participationSnaps!==69||r.reason!=='SCHOOL_TWO_TABLE_SNAP_CONFLICT')throw Error('FINAL_CONFLICT_CHANGED');
 // Official pregame/next-game cumulative defensive snapshots: 191 and 256,
 // also corroborated by the later school game chart. PFF reports 64 separately.
 const previous=p.records.filter(x=>x.name==='Wade Woodaz'&&x.gameIndex<3);
 if(previous.length!==3||previous.reduce((s,x)=>s+x.snaps,0)!==191||256-191!==r.snaps)throw Error('DEFENSIVE_CUMULATIVE_MISMATCH');
 const season=p.records.filter(x=>x.name==='Wade Woodaz');
 if(season.length!==11||season.reduce((s,x)=>s+x.snaps,65)!==610)throw Error('DEFENSIVE_SEASON_MISMATCH');
 const observation={gameIndex:3,jersey:17,name:r.name,position:r.position,snaps:65,schoolTackles:r.schoolTackles};
 proof.set(JSON.stringify([2025,3,17,r.name]),{method:'SCHOOL_DEFENSIVE_CUMULATIVE_DELTA_AND_GAME_CHART',sourceBefore,sourceAfter,sourceLater,beforeDefensiveSnaps:191,afterDefensiveSnaps:256,defensiveSnaps:65,participationSnaps:69,participationDifferenceUnexplained:true,independentSource,independentReportedSnaps:64,independentSnapChartVerified:false,eligibleForCalibration:false});
 return parsed.map(x=>x===p?{...x,records:[...x.records,observation],schoolCrosscheckedRows:x.records.length+1,withheld:[]}:x);
}
function pendingGroups(pending){
 const by=new Map();
 for(const r of pending){const key=JSON.stringify([r.date.slice(0,4),r.name,r.jersey]),g=by.get(key)??{year:Number(r.date.slice(0,4)),name:r.name,jersey:r.jersey,rows:0,statuses:{},candidates:new Map()};g.rows++;g.statuses[r.status]=(g.statuses[r.status]??0)+1;for(const c of r.candidates??[]){g.candidates.set(c.id,c);}by.set(key,g);}
 return [...by.values()].map(g=>({...g,candidates:[...g.candidates.values()]})).sort((a,b)=>b.rows-a.rows||a.name.localeCompare(b.name));
}
function run(){
 const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{normalize}=require('./ncaaf-stat-foundation.cjs'),dir='.ncaaf-snap-chart-input-v3';
 const base=supplementRows(sources.map(s=>readSource(path.join(dir,'school-'+s.year+'.pdf'),s)));
 const parsed=finalConflict(base.parsed,base.proof);
 const extra=manifest.map(m=>extension(JSON.parse(fs.readFileSync(path.join(dir,'game-'+m[0]+'.json'))),m,normalize));
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v5.json','utf8'));
 const q=audit({archives:loadAll(),gameReader:archiveGame,extra,parsed,indexGame,previous,recovery:recover,expected:{2024:378,2025:335}});
 function getProof(r){const year=Number(r.date.slice(0,4)),i=sources.find(s=>s.year===year).games.findIndex(g=>year+'-'+g[1]===r.date);return base.proof.get(JSON.stringify([year,i,r.jersey,r.name]))??null;}
 const rows=q.rows.map(r=>({...r,sourceReconciliation:getProof(r)})),schoolOnly=q.pending.map(r=>({...r,schoolPlayerKey:schoolKey(r.date.slice(0,4),r),playerKey:null,eligibleForCalibration:false,sourceReconciliation:getProof(r)}));
 if(q.report.missingPrior.length||q.report.priorLinkRetained!==previous.rows.length||rows.length+schoolOnly.length!==713||[...rows,...schoolOnly].filter(r=>r.sourceReconciliation).length!==22)throw Error('FINAL_SOURCE_REGRESSION');
 const resolved=[...rows,...schoolOnly].filter(r=>r.sourceReconciliation?.method==='SCHOOL_DEFENSIVE_CUMULATIVE_DELTA_AND_GAME_CHART');if(resolved.length!==1)throw Error('FINAL_CASE_MISSING');
 const report={...q.report,contract:'ncaaf-school-snap-chart-v6',sourceReconciled:22,gameSpecificOrExplicitSupplement:14,seasonTotalOnly:8,sourceConflicts:0,independentDisagreements:1,schoolEvidenceRows:713,schoolOnlyRows:schoolOnly.length,schoolRequests:0,espnRequests:0};
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v6.json',JSON.stringify({report,rows,schoolOnly,sourceConflicts:[]}));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V6',JSON.stringify(report));console.log('NCAAF_SCHOOL_SNAP_FINAL_CASE_V6',JSON.stringify(resolved));console.log('NCAAF_SCHOOL_SNAP_PENDING_GROUPS_V6',JSON.stringify(pendingGroups(q.pending)));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={finalConflict,pendingGroups};
