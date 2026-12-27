'use strict';
const fs=require('node:fs');
const conflict={
 name:'Zaire Patterson',year:2025,playerKey:'ncaaf:espn:4431502',
 gameChartSource:'https://storage.googleapis.com/gopsusports-prod/2025/12/19/FOqITJ84VbIuS7bEgH6HZuK1LOo58WxVczeeI3dK.pdf#page=45',
 gameChartPublicationDate:'2025-12-19',
 finalChartSource:'https://data.clemsontigers.com/pdf/football/2025-26/ClemsonFBStats.pdf',
 schoolBioSource:'https://clemsontigers.com/sports/football/roster/player/zaire-patterson',
 chartTotal:14,bioTotal:13,independentCountVerified:false,
 status:'SCHOOL_SEASON_BIO_TOTAL_DISAGREEMENT',
 disposition:'PRESERVE_GAME_COUNTS_WITH_CONFLICT_FLAG',
 games:[{date:'2025-10-04',gameId:'401754552',snaps:1},{date:'2025-10-11',gameId:'401754558',snaps:1},{date:'2025-11-22',gameId:'401754605',snaps:12}]
};
function reconcile(previous){
 if(previous.report.contract!=='ncaaf-school-snap-chart-v9'||previous.rows.length!==675||previous.schoolOnly.length!==38)throw Error('BASELINE_INVALID');
 const mismatches=previous.report.schoolBioComparisons.filter(x=>!x.sameTotal);
 if(mismatches.length!==1||mismatches[0].name!==conflict.name||mismatches[0].year!==conflict.year||mismatches[0].chartTotal!==conflict.chartTotal||mismatches[0].schoolBioSeasonSnaps!==conflict.bioTotal)throw Error('BIO_CONFLICT_CHANGED');
 const selected=previous.rows.filter(r=>r.name===conflict.name&&r.date.startsWith('2025-'));
 if(selected.length!==3||conflict.games.some(g=>selected.filter(r=>r.playerKey===conflict.playerKey&&r.gameId===g.gameId&&r.date===g.date&&r.individualDefensiveSnaps===g.snaps&&r.source===conflict.finalChartSource&&r.eligibleForCalibration===false&&r.independentSnapChartVerified===false).length!==1))throw Error('GAME_CHART_CONFLICT_CHANGED');
 const ids=new Set(selected.map(r=>r.gameId));
 const rows=previous.rows.map(r=>r.playerKey===conflict.playerKey&&ids.has(r.gameId)?{...r,schoolBioSnapConflict:{status:conflict.status,disposition:conflict.disposition,chartTotal:14,bioTotal:13,gameChartSource:conflict.gameChartSource,schoolBioSource:conflict.schoolBioSource},eligibleForCalibration:false}:r);
 return {...previous,rows,report:{...previous.report,contract:'ncaaf-school-snap-chart-v10',schoolBioDisagreements:1,schoolBioConflictRows:3,schoolBioConflictDetails:[conflict],priorLinkRetained:675,schoolRequests:0,espnRequests:0,paidRequests:0}};
}
if(require.main===module){try{const q=reconcile(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v9.json','utf8')));fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v10.json',JSON.stringify(q));console.log('NCAAF_SCHOOL_SNAP_CHART_V10',JSON.stringify(q.report));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={reconcile,conflict};
