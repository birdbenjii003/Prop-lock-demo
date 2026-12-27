'use strict';
// Close final identity gap; preserve source disagreement and shadow-only eligibility.
const fs=require('node:fs');
const {sources}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const {validateEvidence}=require('./prop-lock-ncaaf-school-snap-chart-v11.cjs');
const evidence=[require('../data/ncaaf/wilkinson-2025-roster-identity.json')];
const STATUS='SCHOOL_CHART_DATED_ROSTER_ID_SHADOW';
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
function reconcile(previous,all=evidence){
 if(previous.report.contract!=='ncaaf-school-snap-chart-v11'||previous.rows.length!==711||previous.schoolOnly.length!==2||previous.sourceConflicts.length!==0)throw Error('BASELINE_INVALID');
 if(previous.schoolOnly.some(r=>r.name!=='Joe Wilkinson'||r.jersey!==31||r.snaps!==1||!['401754558','401754605'].includes(r.gameId)))throw Error('UNEXPECTED_PENDING');
 const map=validateEvidence(all),rows=[...previous.rows],schoolOnly=[],added=[],summary=structuredClone(previous.report.summary);
 const seen=new Set(rows.map(r=>JSON.stringify([r.gameId,r.team,r.playerKey]))),eventLogCounts={};
 for(const r of previous.schoolOnly){
  const year=Number(r.date.slice(0,4)),v=map.get(year+'|'+r.name);
  if(!v){schoolOnly.push(r);continue;}
  const {s,p,a,events,special}=v,src=sources.find(x=>x.year===year),key='ncaaf:espn:'+a.id,k=JSON.stringify([r.gameId,'228',key]);
  const gameSource=src.games.find(x=>year+'-'+x[1]===r.date);
  if(!gameSource||p.schoolJersey!==r.jersey||!['INSUFFICIENT_EXACT_SEASON_PROOF','SEASON_EXACT_NAME_NOT_FOUND'].includes(r.status)||r.candidates.some(x=>x.id!==a.id||x.localNotPlayed||!x.jerseys.includes(r.jersey))||r.localJerseyMatches.some(x=>x.id===a.id&&x.notPlayed)||seen.has(k)||!Number.isInteger(r.snaps)||r.snaps<=0)throw Error('TARGET_CONFLICT:'+r.gameId+':'+r.name);
  const season=summary.find(x=>x.year===year),game=season?.gameCoverage.find(x=>x.gameId===r.gameId&&x.date===r.date);
  if(!game||game.pending<1||norm(game.opponent)!==norm(gameSource[0])||!(season.identityCounts[r.status]>0))throw Error('SUMMARY_CONFLICT');
  const eventStatus=events.has(r.gameId)?events.get(r.gameId)?'PLAYED_TRUE':'PLAYED_FALSE_CONFLICT':p.eventLog.empty?'EVENT_LOG_UNAVAILABLE':'EVENT_ABSENT';
  const linked={status:STATUS,identityPolicy:'DATED_SCHOOL_ROSTER_AND_HISTORICAL_PROVIDER_MEMBERSHIP',playerKey:key,gameId:r.gameId,date:r.date,team:'228',name:r.name,jersey:r.jersey,position:p.schoolPosition,opponent:gameSource[2],individualDefensiveSnaps:r.snaps,source:src.url,sourceSha256:src.sha,schoolPlayerKey:r.schoolPlayerKey,publishedAfterSeason:true,providerHistoricalTeamVerified:true,providerHistoricalJerseyUnverified:a.jersey!==String(r.jersey),providerMetadataJersey:Number(a.jersey),providerMetadataPosition:a.position,providerHistoricalPositionMismatch:special,providerGameAppearanceVerified:false,providerEventLogStatus:eventStatus,externalGameListed:false,identityEvidence:{schoolRoster:s.schoolRosterSource,schoolRosterSha256:s.schoolRosterSha256,schoolRosterLine:p.schoolLine,providerRoster:s.providerRosterSource,providerRosterSha256:s.providerRosterSha256,providerProfile:a.$ref,providerProfileSha256:p.profileSha256,providerEventLog:p.eventLog.ref,providerEventLogSha256:p.eventLogSha256,positionChangeSource:special?'https://clemsontigers.com/sports/football/roster/season/2025/player/markus-dixon':null},sourceReconciliation:r.sourceReconciliation??null,officialStatRowAdded:false,independentSnapChartVerified:false,eligibleForCalibration:false,snapShare:null};
  rows.push(linked);added.push(linked);seen.add(k);eventLogCounts[eventStatus]=(eventLogCounts[eventStatus]??0)+1;game.pending--;game.shadow++;game.datedRosterIdentity=(game.datedRosterIdentity??0)+1;season.identityCounts[r.status]--;season.identityCounts[STATUS]=(season.identityCounts[STATUS]??0)+1;
 }
 if(rows.length!==713||schoolOnly.length!==0||added.length!==2||seen.size!==rows.length)throw Error('ROW_ACCOUNTING');
 if(eventLogCounts.EVENT_LOG_UNAVAILABLE!==2)throw Error('EVENT_LOG_STATUS_CHANGED');
 const report={...previous.report,contract:'ncaaf-school-snap-chart-v12',summary,shadowRows:previous.report.shadowRows+added.length,datedRosterIdentityRows:previous.report.datedRosterIdentityRows+added.length,datedRosterEventLogStatuses:{...previous.report.datedRosterEventLogStatuses,EVENT_LOG_UNAVAILABLE:previous.report.datedRosterEventLogStatuses.EVENT_LOG_UNAVAILABLE+(eventLogCounts.EVENT_LOG_UNAVAILABLE??0)},datedRosterJerseyMismatchRows:previous.report.datedRosterJerseyMismatchRows+added.filter(r=>r.providerHistoricalJerseyUnverified).length,datedRosterPositionMismatchRows:previous.report.datedRosterPositionMismatchRows+added.filter(r=>r.providerHistoricalPositionMismatch).length,pendingRows:schoolOnly.length,schoolOnlyRows:schoolOnly.length,priorLinkRetained:previous.rows.length,schoolRequests:0,espnRequests:0,paidRequests:0};
 return {...previous,report,rows,schoolOnly};
}
if(require.main===module){try{const q=reconcile(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v11.json','utf8')));fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v12.json',JSON.stringify(q));console.log('NCAAF_SCHOOL_SNAP_CHART_V12',JSON.stringify(q.report));console.log('NCAAF_SCHOOL_SNAP_FINAL_RECOVERY_V12',JSON.stringify(q.rows.slice(-2)));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={reconcile,evidence};
