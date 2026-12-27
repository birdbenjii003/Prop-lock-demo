'use strict';
// Historical roster ID plus independent game-list evidence. Preserve explicit
// provider event-log contradictions; do not convert school snaps to canonical outcomes.
const fs=require('node:fs');
const evidence=require('../data/ncaaf/mayo-patterson-roster-identity.json');
const {sources}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const STATUS='SCHOOL_CHART_ROSTER_AND_EXTERNAL_GAME_LOG_ID_SHADOW';
const policy='HISTORICAL_ROSTER_WITH_EXTERNAL_GAME_LIST';
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
function validateEvidence(e){
 const a=e.providerHistorical,r=e.providerRosterMembership,l=e.providerEventLog;
 const path=(ref,expected)=>{try{const u=new URL(ref);return u.hostname==='sports.core.api.espn.com'&&u.pathname.endsWith(expected);}catch{return false;}};
 const emptyLog=Object.keys(l).length===1&&typeof l.$ref==='string';
 const person='/seasons/'+e.season+'/athletes/'+a.id,team='/seasons/'+e.season+'/teams/228';
 if(![2024,2025].includes(e.season)||e.schoolTeam!=='228'||!/^\d+$/.test(a.id)||a.fullName!==e.schoolPlayer||a.displayName!==e.schoolPlayer||a.jersey!==String(e.schoolJersey)||!['DE','DL','DT'].includes(a.position.abbreviation)||!['DE','DL','DT'].includes(e.schoolPosition)||a.birthPlace.city!==e.schoolHometown.city||a.birthPlace.state!==e.schoolHometown.state||!path(a.$ref,person)||!path(a.team.$ref,team)||a.teams.length!==1||!path(a.teams[0].$ref,team)||r.pageCount!==1||!Number.isInteger(r.count)||r.count<1||r.matches.length!==1||!path(r.matches[0].$ref,person)||!path(a.eventLog.$ref,person+'/eventlog')||!path(l.$ref,person+'/eventlog')||(!emptyLog&&(!l.teams||!l.events||!Object.keys(l.teams).every(x=>x==='228')||l.events.count!==l.events.items.length||l.events.pageCount>1))||Object.values(e.rawSha256).length!==3||Object.values(e.rawSha256).some(x=>!(/^[a-f0-9]{64}$/.test(x))))throw Error('ROSTER_EVIDENCE_INVALID');
 if(!e.schoolSource.startsWith('https://clemsontigers.com/')||!(/^https:\/\/www\.(sports-reference\.com|statmuse\.com)\//.test(e.independentGameLogSource)))throw Error('SOURCE_HOST_INVALID');
 const events=new Map(),games=new Map(),src=sources.find(s=>s.year===e.season);
 for(const x of (emptyLog?[]:l.events.items)){const id=x.event.$ref.match(/\/events\/(\d+)\?/u)?.[1];if(!id||events.has(id)||x.teamId!=='228'||typeof x.played!=='boolean'||!path(x.competition.$ref,'/events/'+id+'/competitions/'+id))throw Error('EVENT_LOG_INVALID');events.set(id,x.played);}
 for(const g of e.independentGameLog){const s=src.games.find(x=>e.season+'-'+x[1]===g.date);if(!s||games.has(g.date)||slug(g.opponent)!==slug(s[0])||g.schoolScore!==s[3]||g.opponentScore!==s[4])throw Error('EXTERNAL_GAME_IDENTITY_CONFLICT');games.set(g.date,g);}
 if(!games.size)throw Error('EXTERNAL_GAME_LOG_EMPTY');
 return {id:a.id,events,games,src,emptyLog};
}
function reconcile(previous,all=evidence){
 if(previous.report.contract!=='ncaaf-school-snap-chart-v8'||previous.rows.length!==661||previous.schoolOnly.length!==52)throw Error('BASELINE_INVALID');
 const map=new Map(),rows=[...previous.rows],schoolOnly=[],added=[],summary=structuredClone(previous.report.summary);
 for(const e of all){const k=e.season+'|'+e.schoolPlayer;if(map.has(k))throw Error('DUPLICATE_EVIDENCE');map.set(k,{e,...validateEvidence(e)});}
 const seen=new Set(rows.map(r=>JSON.stringify([r.gameId,r.team,r.playerKey])));
 for(const r of previous.schoolOnly){
  const year=Number(r.date.slice(0,4)),v=map.get(year+'|'+r.name);
  if(!v){schoolOnly.push(r);continue;}
  const {e,id,events,games,src,emptyLog}=v,playerKey='ncaaf:espn:'+id,key=JSON.stringify([r.gameId,'228',playerKey]),g=games.get(r.date);
  if(!g||e.schoolJersey!==r.jersey||!['INSUFFICIENT_EXACT_SEASON_PROOF','SEASON_EXACT_NAME_NOT_FOUND'].includes(r.status)||r.candidates.some(x=>x.id!==id||x.localNotPlayed||!x.jerseys.includes(r.jersey))||r.localJerseyMatches.some(x=>x.id===id&&x.notPlayed)||seen.has(key)||!Number.isInteger(r.snaps)||r.snaps<=0)throw Error('TARGET_CONFLICT:'+r.gameId+':'+r.name);
  const season=summary.find(x=>x.year===year),game=season?.gameCoverage.find(x=>x.gameId===r.gameId&&x.date===r.date);
  if(!game||game.pending<1||slug(game.opponent)!==slug(g.opponent)||!(season.identityCounts[r.status]>0))throw Error('SUMMARY_CONFLICT');
  const eventLogStatus=events.has(r.gameId)?events.get(r.gameId)?'PLAYED_TRUE':'PLAYED_FALSE_CONFLICT':emptyLog?'EVENT_LOG_UNAVAILABLE':'EVENT_ABSENT';
  const linked={status:STATUS,identityPolicy:policy,playerKey,gameId:r.gameId,date:r.date,team:'228',name:r.name,jersey:r.jersey,position:e.schoolPosition,opponent:src.games.find(x=>year+'-'+x[1]===r.date)[2],individualDefensiveSnaps:r.snaps,source:src.url,sourceSha256:src.sha,schoolPlayerKey:r.schoolPlayerKey,publishedAfterSeason:true,providerHistoricalTeamVerified:true,providerHistoricalJerseyUnverified:false,providerMetadataJersey:e.schoolJersey,providerGameAppearanceVerified:false,providerEventLogStatus:eventLogStatus,externalGameListed:true,sourceReconciliation:r.sourceReconciliation??null,identityEvidence:{schoolSource:e.schoolSource,providerSources:e.sourceUrls,sourceHashes:e.rawSha256,externalGameLog:e.independentGameLogSource,externalGame:g},officialStatRowAdded:false,independentSnapChartVerified:false,eligibleForCalibration:false,snapShare:null};
  rows.push(linked);added.push(linked);seen.add(key);game.pending--;game.shadow++;game.externalGameLogIdentity=(game.externalGameLogIdentity??0)+1;season.identityCounts[r.status]--;season.identityCounts[STATUS]=(season.identityCounts[STATUS]??0)+1;
 }
 if(added.length!==14||rows.length+schoolOnly.length!==713||seen.size!==rows.length)throw Error('ROW_ACCOUNTING');
 // Record school bio season counts as a separate check, never silently adjust a row.
 const schoolBioComparisons=all.map(e=>{const rs=rows.filter(r=>r.name===e.schoolPlayer&&r.date.startsWith(e.season+'-')),chartTotal=rs.reduce((s,r)=>s+r.individualDefensiveSnaps,0);return {name:e.schoolPlayer,year:e.season,chartRows:rs.length,chartTotal,schoolBioSeasonSnaps:e.schoolBioSeasonSnaps,sameTotal:chartTotal===e.schoolBioSeasonSnaps,source:e.schoolSource};});
 const eventLogCounts={};for(const r of added)eventLogCounts[r.providerEventLogStatus]=(eventLogCounts[r.providerEventLogStatus]??0)+1;
 const report={...previous.report,summary,contract:'ncaaf-school-snap-chart-v9',shadowRows:previous.report.shadowRows+added.length,externalGameLogIdentityRows:added.length,providerEventLogDisagreements:eventLogCounts,schoolBioComparisons,pendingRows:schoolOnly.length,schoolOnlyRows:schoolOnly.length,priorLinkRetained:previous.rows.length,schoolRequests:0,espnRequests:0,paidRequests:0};
 return {report,rows,schoolOnly,sourceConflicts:previous.sourceConflicts};
}
function run(){
 const previous=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v8.json','utf8')),q=reconcile(previous);
 fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v9.json',JSON.stringify(q));
 console.log('NCAAF_SCHOOL_SNAP_CHART_V9',JSON.stringify(q.report));
 console.log('NCAAF_SCHOOL_SNAP_ID_RECOVERY_V9',JSON.stringify(q.rows.filter(r=>r.identityPolicy===policy).map(r=>({name:r.name,date:r.date,playerKey:r.playerKey,providerEventLogStatus:r.providerEventLogStatus}))));
}
if(require.main===module){try{run();}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={validateEvidence,reconcile};
