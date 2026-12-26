'use strict';
// Source reconciliation with manually reviewed official school supplementary records.
// Same publisher, not independent validation. No canonical or projection promotion.
const fs=require('node:fs'),path=require('node:path');
const {sources,readSource}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const {manifest,extension,audit}=require('./prop-lock-ncaaf-school-snap-chart-v3.cjs');
const {recover,schoolKey}=require('./prop-lock-ncaaf-school-snap-chart-v4.cjs');
const supplement='https://data.clemsontigers.com/pdf/football/2025-26/Supplement.pdf';
const woodsBio='https://clemsontigers.com/sports/football/roster/player/peter-woods';
const wilkinsonNotes='https://data.clemsontigers.com/pdf/football/2025-26/Notes/2025-13-PennState.pdf#page=52';
const verified=[
 ['Peter Woods',11,2024,5,31,32,supplement+'#page=25','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['Peter Woods',11,2024,6,30,31,supplement+'#page=25','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['Peter Woods',11,2024,7,14,15,supplement+'#page=25','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['Peter Woods',11,2024,10,19,20,supplement+'#page=25','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['Peter Woods',11,2024,11,43,44,supplement+'#page=25','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['DeMonte Capehart',19,2024,5,27,28,supplement+'#page=6','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['DeMonte Capehart',19,2024,6,27,28,supplement+'#page=6','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['DeMonte Capehart',19,2024,7,24,25,supplement+'#page=6','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['Payton Page',55,2024,10,20,21,supplement+'#page=17','SECOND_PUBLICATION_DEFENSIVE_COUNT'],
 ['Payton Page',55,2024,11,43,44,supplement+'#page=17','SECOND_PUBLICATION_DEFENSIVE_COUNT'],
 ['Barrett Carter',0,2024,10,38,39,supplement+'#page=6','OFFENSIVE_SNAP_EXPLICIT_GAME'],
 ['Peter Woods',11,2025,3,55,56,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,4,29,30,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,5,29,31,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,6,52,53,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,7,50,53,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,8,62,63,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,9,53,55,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Peter Woods',11,2025,11,45,47,woodsBio,'SEASON_OFFENSIVE_TOTAL_RECONCILIATION'],
 ['Joe Wilkinson',31,2025,5,1,null,wilkinsonNotes,'SECOND_PUBLICATION_PARTICIPATION_COUNT'],
 ['Joe Wilkinson',31,2025,10,1,null,wilkinsonNotes,'SECOND_PUBLICATION_PARTICIPATION_COUNT']
];
function supplementRows(parsed){
 const out=[],proof=new Map();
 for(const p of parsed){
  const additions=[],remaining=[];
  for(const r of p.withheld){
   const v=verified.find(([name,j,year,i,s,t])=>p.year===year&&r.jersey===j&&r.gameIndex===i&&r.snaps===s&&(t===null?r.reason==='SCHOOL_FULL_NAME_OR_JERSEY_UNRESOLVED'&&r.surname==='WILKINSON':r.name===name&&r.participationSnaps===t&&r.reason==='SCHOOL_TWO_TABLE_SNAP_CONFLICT'));
   if(!v){remaining.push(r);continue;}
   const [name,jersey,year,gameIndex,snaps,total,source,method]=v,position=name==='Joe Wilkinson'?'S':r.position;
   const obs={gameIndex,jersey,name,position,snaps,schoolTackles:r.schoolTackles};
   additions.push(obs);proof.set(JSON.stringify([year,gameIndex,jersey,name]),{source,method,defensiveSnaps:snaps,participationSnaps:total,independentSnapChartVerified:false});
  }
  if(p.year===2025){
   const all=[...p.records,...additions].filter(x=>x.name==='Peter Woods');
   const extra=p.withheld.filter(x=>x.name==='Peter Woods').reduce((s,x)=>s+x.participationSnaps-x.snaps,0);
   if(all.length!==12||all.reduce((s,x)=>s+x.snaps,0)!==554||extra!==13)throw Error('WOODS_2025_SEASON_TOTAL_CONFLICT');
  }
  out.push({...p,records:[...p.records,...additions],schoolCrosscheckedRows:p.records.length+additions.length,withheld:remaining});
 }
 if(proof.size!==21||out.reduce((s,p)=>s+p.withheld.length,0)!==1)throw Error('SOURCE_RECONCILIATION_ACCOUNTING');
 return {parsed:out,proof};
}
function run(){
 const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{normalize}=require('./ncaaf-stat-foundation.cjs'),dir='.ncaaf-snap-chart-input-v3';
 const {parsed,proof}=supplementRows(sources.map(s=>readSource(path.join(dir,'school-'+s.year+'.pdf'),s)));
 const extra=manifest.map(m=>extension(JSON.parse(fs.readFileSync(path.join(dir,'game-'+m[0]+'.json'))),m,normalize));
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v4.json','utf8'));
 const q=audit({archives:loadAll(),gameReader:archiveGame,extra,parsed,indexGame,previous,recovery:recover,expected:{2024:378,2025:334}});
 function getProof(r){const year=Number(r.date.slice(0,4)),i=sources.find(s=>s.year===year).games.findIndex(g=>year+'-'+g[1]===r.date);return proof.get(JSON.stringify([year,i,r.jersey,r.name]))??null;}
 const rows=q.rows.map(r=>({...r,sourceReconciliation:getProof(r)})),schoolOnly=q.pending.map(r=>({...r,schoolPlayerKey:schoolKey(r.date.slice(0,4),r),playerKey:null,eligibleForCalibration:false,sourceReconciliation:getProof(r)})),sourceConflicts=parsed.flatMap(p=>p.withheld.map(r=>({...r,year:p.year,date:p.year+'-'+sources.find(s=>s.year===p.year).games[r.gameIndex][1]})));
 if(q.report.missingPrior.length||q.report.priorLinkRetained!==previous.rows.length||rows.filter(r=>r.sourceReconciliation).length+schoolOnly.filter(r=>r.sourceReconciliation).length!==21||rows.length+schoolOnly.length+sourceConflicts.length!==713)throw Error('SOURCE_RECONCILIATION_REGRESSION');
 const report={...q.report,contract:'ncaaf-school-snap-chart-v5',sourceReconciled:21,gameSpecificOrExplicitSupplement:13,seasonTotalOnly:8,sourceConflicts:sourceConflicts.length,schoolOnlyRows:schoolOnly.length,schoolEvidenceRows:rows.length+schoolOnly.length,schoolRequests:0,espnRequests:0};
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v5.json',JSON.stringify({report,rows,schoolOnly,sourceConflicts}));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V5',JSON.stringify(report));console.log('NCAAF_SCHOOL_SNAP_CONFLICTS_V5',JSON.stringify(sourceConflicts));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={supplementRows,verified};
