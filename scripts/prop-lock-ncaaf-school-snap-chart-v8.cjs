'use strict';
// Roster ID shadow, explicitly distinct from game-appearance identity proof.
const fs=require('node:fs');
const evidence=require('../data/ncaaf/covil-2024-roster-identity.json');
function validateEvidence(e){
 const a=e.providerHistorical,v=e.providerCurrent,roster=e.providerRosterMembership,events=e.providerEventLog;
 const path=(ref,expected)=>{try{return new URL(ref).hostname==='sports.core.api.espn.com'&&new URL(ref).pathname.endsWith(expected);}catch{return false;}};
 const team='/seasons/2024/teams/228',athlete='/seasons/2024/athletes/4685316',name='Sherrod Covil';
 if(e.season!==2024||e.schoolTeam!=='228'||e.schoolPlayer!=='Sherrod Covil Jr.'||e.schoolJersey!==5||e.schoolPosition!=='S'||a.id!=='4685316'||v.id!==a.id||a.fullName!==name||a.displayName!==name||v.fullName!==name||a.jersey!=='7'||v.jersey!=='7'||a.position.abbreviation!=='S'||v.position.abbreviation!=='S'||!path(a.$ref,athlete)||!path(a.team.$ref,team)||a.teams.length!==1||!path(a.teams[0].$ref,team)||roster.pageCount!==1||roster.matches.length!==1||!path(roster.matches[0].$ref,athlete)||!path(events.$ref,athlete+'/eventlog')||Object.keys(events.teams).join(',')!=='228'||events.events.pageCount!==1||events.events.count!==events.events.items.length)throw Error('HISTORICAL_ID_EVIDENCE_INVALID');
 for(const x of [a,v])if(x.birthPlace.city!==e.schoolHometown.city||x.birthPlace.state!==e.schoolHometown.state)throw Error('HISTORICAL_ID_HOMETOWN_CONFLICT');
 if(Object.values(e.rawSha256).length!==4||Object.values(e.rawSha256).some(x=>!(/^[a-f0-9]{64}$/.test(x))))throw Error('HISTORICAL_ID_SOURCE_HASH_INVALID');
 const notPlayed=new Set();
 for(const x of events.events.items){const id=x.event.$ref.match(/\/events\/(\d+)\?/u)?.[1];if(!id||x.teamId!=='228'||typeof x.played!=='boolean')throw Error('HISTORICAL_ID_EVENTLOG_INVALID');if(!x.played)notPlayed.add(id);}
 return {id:a.id,notPlayed};
}
function reconcile(previous,e=evidence){
 const {id,notPlayed}=validateEvidence(e),playerKey='ncaaf:espn:'+id,rows=[...previous.rows],schoolOnly=[],added=[];
 if(previous.report.contract!=='ncaaf-school-snap-chart-v7'||rows.length!==654||previous.schoolOnly.length!==59)throw Error('HISTORICAL_ID_BASELINE');
 const seen=new Set(rows.map(r=>JSON.stringify([r.gameId,r.team,r.playerKey])));
 for(const r of previous.schoolOnly){
  if(r.name!==e.schoolPlayer||!r.date.startsWith('2024-')||r.jersey!==5){schoolOnly.push(r);continue;}
  if(r.status!=='SEASON_EXACT_NAME_NOT_FOUND'||r.candidates.length||notPlayed.has(r.gameId)||seen.has(JSON.stringify([r.gameId,'228',playerKey]))||r.localJerseyMatches.some(x=>x.id===id&&x.notPlayed))throw Error('HISTORICAL_ROSTER_TARGET_CONFLICT:'+r.gameId);
  const linked={status:'SCHOOL_CHART_HISTORICAL_ROSTER_ID_SHADOW',identityPolicy:'HISTORICAL_ROSTER_MEMBERSHIP_WITH_SCHOOL_TRANSFER_BIO',playerKey,gameId:r.gameId,date:r.date,team:'228',name:r.name,jersey:r.jersey,position:'S',individualDefensiveSnaps:r.snaps,source:'https://data.clemsontigers.com/pdf/football/2024-25/ClemsonFBStats.pdf',sourceSha256:'016e72f354327275bcc594547ae5d72f14fb25eef4674c55874493ecfed707fa',schoolPlayerKey:r.schoolPlayerKey,publishedAfterSeason:true,providerHistoricalTeamVerified:true,providerGameAppearanceVerified:false,providerHistoricalJerseyUnverified:true,providerMetadataJersey:7,sourceReconciliation:r.sourceReconciliation??null,identityEvidence:{schoolSource:e.schoolSource,transferSource:e.transferSource,providerSources:e.sourceUrls,sourceHashes:e.rawSha256},officialStatRowAdded:false,independentSnapChartVerified:false,eligibleForCalibration:false,snapShare:null};rows.push(linked);added.push(linked);seen.add(JSON.stringify([r.gameId,'228',playerKey]));
 }
 if(added.length!==7||rows.length+schoolOnly.length!==713||seen.size!==rows.length)throw Error('HISTORICAL_ROSTER_ACCOUNTING');
 const summary=structuredClone(previous.report.summary);
 if(!Array.isArray(summary))throw Error('HISTORICAL_ROSTER_SUMMARY_MISSING');
 const season=summary.find(x=>x.year===2024);if(!season)throw Error('HISTORICAL_ROSTER_SUMMARY_SEASON');
 for(const r of added){const game=season.gameCoverage.find(x=>x.gameId===r.gameId);if(!game||game.pending<1)throw Error('HISTORICAL_ROSTER_SUMMARY_GAME');game.pending--;game.shadow++;game.rosterOnlyIdentity=(game.rosterOnlyIdentity??0)+1;}
 if(season.identityCounts.SEASON_EXACT_NAME_NOT_FOUND<added.length)throw Error('HISTORICAL_ROSTER_SUMMARY_COUNTS');
 season.identityCounts.SEASON_EXACT_NAME_NOT_FOUND-=added.length;season.identityCounts.SCHOOL_CHART_HISTORICAL_ROSTER_ID_SHADOW=added.length;
 const report={...previous.report,summary,contract:'ncaaf-school-snap-chart-v8',shadowRows:previous.report.shadowRows+added.length,rosterOnlyIdentityRows:added.length,pendingRows:schoolOnly.length,schoolOnlyRows:schoolOnly.length,priorLinkRetained:previous.rows.length,schoolRequests:0,espnRequests:0,paidRequests:0};
 return {report,rows,schoolOnly,sourceConflicts:previous.sourceConflicts};
}
function run(){
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v7.json','utf8')),q=reconcile(previous);
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v8.json',JSON.stringify(q));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V8',JSON.stringify(q.report));
 console.log('NCAAF_SCHOOL_SNAP_ROSTER_RECOVERY_V8',JSON.stringify(q.rows.filter(r=>r.identityPolicy==='HISTORICAL_ROSTER_MEMBERSHIP_WITH_SCHOOL_TRANSFER_BIO').map(r=>({gameId:r.gameId,date:r.date,name:r.name,playerKey:r.playerKey,providerGameAppearanceVerified:r.providerGameAppearanceVerified}))));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={validateEvidence,reconcile};
