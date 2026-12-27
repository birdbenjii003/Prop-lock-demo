'use strict';
// Correct a secondary publication's false positive; never create a zero or
// additional game outcome from the absence of a positive school row.
const fs=require('node:fs');
const proof={
 name:'Amare Adams',year:2025,date:'2025-11-22',gameId:'401754605',jersey:95,
 disputedSource:'https://www.tigernet.com/clemson-football/news/notable-pff-grades-and-snaps-for-clemsons-win-going-into-the-south-carolina-game-47633',
 disputedSnaps:15,
 officialGamebook:'https://data.clemsontigers.com/pdf/football/2025-26/BoxScores/CU251122.pdf#page=7',
 officialGamebookSha256:'0aa1e01964e8039e42ff7c1203d9e038128d9c286c18ffec9761ac14201a9d08',
 officialGamebookHasClemsonParticipant:false,
 pregameSource:'https://www.tigernet.com/clemson-football/news/clemson-defender-amare-adams-to-miss-furman-game-47619',
 postgameCoachSource:'https://www.tigernet.com/clemson-football/news/swinney-announces-two-season-ending-injuries-47623',
 independentAppearanceSource:'https://www.cfbstats.com/2025/player/147/50311655/tackle/gamelog.html',
 independentAppearanceStatus:'DID_NOT_PLAY',
 officialSeasonBio:'https://clemsontigers.com/sports/football/roster/season/2025/player/amare-adams',
 schoolSeasonSnaps:107,schoolSeasonGames:10,pffSeasonSnaps:110,
 disposition:'REJECT_SECONDARY_REPORT_POSITIVE_DUE_TO_CONFIRMED_NONPARTICIPATION',
 rawPffGameChartVerified:false
};
function reconcile(previous){
 const r=previous.report;if(r.contract!=='ncaaf-school-snap-chart-v13'||previous.rows.length!==713||previous.schoolOnly.length!==0||r.pffPositiveWithoutSchoolRow.length!==1||r.canonicalSnapRows!==0)throw Error('BASELINE_INVALID');
 const [x]=r.pffPositiveWithoutSchoolRow;
 if(x.name!==proof.name||x.date!==proof.date||x.snaps!==proof.disputedSnaps||x.source!==proof.disputedSource||previous.rows.some(a=>a.date===proof.date&&a.name===proof.name))throw Error('DNP_CONFLICT_CHANGED');
 const s=previous.seasonComparisons.find(a=>a.year===proof.year&&a.name===proof.name);
 if(s?.schoolSeasonSnaps!==proof.schoolSeasonSnaps||s?.schoolRows!==proof.schoolSeasonGames||s?.pffSeasonSnaps!==proof.pffSeasonSnaps)throw Error('SEASON_PROOF_CHANGED');
 const resolved={...x,status:proof.disposition,proof};
 return {...previous,report:{...r,contract:'ncaaf-school-snap-chart-v14',priorLinkRetained:713,pffPositiveWithoutSchoolRow:[],rejectedSecondaryPositiveReports:[resolved],rejectedSecondaryPositiveReportCount:1,unresolvedPffPositiveWithoutSchoolRows:0,paidRequests:0,schoolRequests:0,espnRequests:0}};
}
if(require.main===module){try{const q=reconcile(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v13.json','utf8')));fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v14.json',JSON.stringify(q));console.log('NCAAF_SCHOOL_SNAP_CHART_V14',JSON.stringify(q.report));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={reconcile,proof};
