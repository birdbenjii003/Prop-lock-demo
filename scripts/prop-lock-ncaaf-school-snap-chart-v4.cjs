'use strict';
// Offline identity reconciliation, strictly separate from official stats and calibration.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const {sources,readSource,resolveSeason}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const {manifest,extension,audit}=require('./prop-lock-ncaaf-school-snap-chart-v3.cjs');
const norm=x=>String(x).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases=[
 {school:'Rob Billings',provider:'Rob Billings IV',jersey:14,years:[2024,2025],source:'https://clemsontigers.com/sports/football/roster/player/rob-billings'},
 {school:'Sherrod Covil Jr.',provider:'Sherrod Covil',jersey:5,years:[2024],source:'https://clemsontigers.com/sports/football/roster/season/2024/player/sherrod-covil-jr'}
];
function recover(observation,game,local,season,failed){
 if(failed.status!=='SEASON_EXACT_NAME_NOT_FOUND')return null;
 const a=aliases.find(x=>x.school===observation.name&&x.jersey===observation.jersey&&x.years.includes(Number(game.date.slice(0,4))));
 if(!a)return null;
 const n=norm(a.school),p=norm(a.provider),same=x=>x.names.has(n)||x.names.has(p);
 const scoped=season.filter(x=>x.team==='228'&&same(x));
 if(new Set(scoped.map(x=>x.id)).size!==1)return null;
 // Never erase a contradiction, collide with another team, or weaken the two-game proof rule.
 if(local.some(x=>same(x)&&(x.team!=='228'||x.notPlayed||x.jerseys.size!==1||!x.jerseys.has(a.jersey))))return null;
 const translate=x=>same(x)?{...x,names:new Set([...x.names,n])}:x;
 const q=resolveSeason(observation,game,local.map(translate),season.map(translate));
 if(!q.playerKey)return null;
 return {...q,identityPolicy:'EXPLICIT_SUFFIX_ALIAS_WITH_TWO_GAME_PROOF',identitySource:a.source,providerAlias:a.provider};
}
function schoolKey(year,row){
 if(!/^\d{4}$/.test(String(year))||!row.name||!Number.isInteger(row.jersey))throw Error('SCHOOL_ID_INVALID');
 return 'ncaaf:school:228:'+year+':'+crypto.createHash('sha256').update(JSON.stringify([norm(row.name),row.jersey])).digest('hex').slice(0,24);
}
function reconcile(result,parsed){
 const sourceOnly=result.pending.map(r=>({...r,schoolPlayerKey:schoolKey(r.date.slice(0,4),r),evidenceStatus:'SCHOOL_CHART_ONLY_PROVIDER_ID_UNRESOLVED',playerKey:null,officialStatRowAdded:false,eligibleForCalibration:false,independentSnapChartVerified:false,snapShare:null}));
 const conflicts=parsed.flatMap(p=>p.withheld.map(r=>({...r,year:p.year,date:p.year+'-'+sources.find(s=>s.year===p.year).games[r.gameIndex][1],status:'WITHHELD_SOURCE_CONFLICT',eligibleForCalibration:false})));
 const ids=new Set([...result.rows.map(r=>[r.gameId,schoolKey(r.date.slice(0,4),r)]),...sourceOnly.map(r=>[r.gameId,r.schoolPlayerKey])].map(x=>JSON.stringify(x)));
 if(ids.size!==result.rows.length+sourceOnly.length||ids.size!==691||conflicts.length!==22)throw Error('SCHOOL_ROW_ACCOUNTING');
 return {report:{...result.report,contract:'ncaaf-school-snap-chart-v4',aliasRecovered:result.rows.filter(r=>r.identityPolicy).length,schoolOnlyRows:sourceOnly.length,schoolSourceConflicts:conflicts.length,schoolEvidenceRows:ids.size,sourcePositiveRows:ids.size+conflicts.length,paidRequests:0,schoolRequests:0,espnRequests:0},rows:result.rows,schoolOnly:sourceOnly,sourceConflicts:conflicts};
}
function run(){
 const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{normalize}=require('./ncaaf-stat-foundation.cjs');
 const dir='.ncaaf-snap-chart-input-v3';
 const parsed=sources.map(src=>readSource(path.join(dir,'school-'+src.year+'.pdf'),src));
 const extra=manifest.map(m=>extension(JSON.parse(fs.readFileSync(path.join(dir,'game-'+m[0]+'.json'))),m,normalize));
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v3.json','utf8'));
 const q=reconcile(audit({archives:loadAll(),gameReader:archiveGame,extra,parsed,indexGame,previous,recovery:recover}),parsed);
 if(q.report.missingPrior.length||q.report.priorLinkRetained!==previous.rows.length||q.report.canonicalSnapRows!==0)throw Error('PREVIOUS_LINK_REGRESSION');
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v4.json',JSON.stringify(q));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V4',JSON.stringify(q.report));
 console.log('NCAAF_SCHOOL_SNAP_CONFLICTS_V4',JSON.stringify(q.sourceConflicts));
 console.log('NCAAF_SCHOOL_SNAP_ALIAS_V4',JSON.stringify(q.rows.filter(r=>r.identityPolicy)));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={recover,schoolKey};
