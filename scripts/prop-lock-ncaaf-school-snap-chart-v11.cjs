'use strict';
// Dated school rosters independently establish biographical identity, not snap counts.
// Keep provider game-log contradictions and historical metadata discrepancies visible.
const fs=require('node:fs');
const {sources}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const evidence=[require('../data/ncaaf/remaining-roster-identities-2024.json'),require('../data/ncaaf/remaining-roster-identities-2025.json')];
const STATUS='SCHOOL_CHART_DATED_ROSTER_ID_SHADOW';
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const state={'S.C.':'SC','Fla.':'FL','Md.':'MD','Texas':'TX','Ga.':'GA','N.C.':'NC','Tenn.':'TN','Pa.':'PA'};
const role={DL:'DL',DT:'DL',DE:'DL',LB:'LB',CB:'DB',DB:'DB',S:'DB'};
const sha=x=>/^[a-f0-9]{64}$/.test(x);
function path(ref,suffix){try{const u=new URL(ref);return u.hostname==='sports.core.api.espn.com'&&u.pathname.endsWith(suffix);}catch{return false;}}
function validateEvidence(all){
 const map=new Map(),ids=new Set();
 for(const s of all){
  const {year}=s,team='/seasons/'+year+'/teams/228';
  if(![2024,2025].includes(year)||s.schoolRosterSource!=='https://data.clemsontigers.com/pdf/football/'+year+'-'+String(year+1).slice(-2)+'/ClemsonRoster.pdf'||!sha(s.schoolRosterSha256)||!sha(s.providerRosterSha256)||!path(s.providerRosterSource,team+'/athletes')||s.providerRosterPageCount!==1||s.providerRosterCount<s.players.length)throw Error('SEASON_ROSTER_INVALID');
  for(const p of s.players){
   const a=p.athlete,l=p.eventLog,key=year+'|'+p.name,idKey=year+'|'+a.id,person='/seasons/'+year+'/athletes/'+a.id;
   const expected=p.name==='Rob Billings'?'Rob Billings IV':p.name;
   const special=p.name==='Markus Dixon'&&year===2025&&p.schoolPosition==='DE'&&a.position==='TE';
   const schoolPrefix=String(p.schoolJersey)+' '+p.name+' '+p.schoolPosition+' ';
   if(p.year!==year||map.has(key)||ids.has(idKey)||!/^\d+$/.test(a.id)||a.fullName!==expected||a.displayName!==expected||!path(a.$ref,person)||!path(a.team.$ref,team)||a.teams.length!==1||!path(a.teams[0].$ref,team)||p.rosterMatch.length!==1||!path(p.rosterMatch[0],person)||!Number.isInteger(p.schoolJersey)||!/^\d+$/.test(a.jersey)||!role[p.schoolPosition]||(!special&&role[p.schoolPosition]!==role[a.position])||!p.schoolLine.replace(/\s+/g,' ').startsWith(schoolPrefix)||!p.schoolLine.includes(p.schoolCity+', '+p.schoolState)||norm(p.schoolCity)!==norm(a.birthPlace.city)||state[p.schoolState]!==a.birthPlace.state||!sha(p.profileSha256)||!sha(p.eventLogSha256)||!path(l.ref,person+'/eventlog')||l.count!==l.events.length||(l.empty?(l.teams.length!==0||l.count!==0):l.teams.length!==1||l.teams[0]!=='228'))throw Error('PLAYER_ROSTER_INVALID:'+key);
   const events=new Map();
   for(const ev of l.events){const id=ev.event.match(/\/events\/(\d+)\?/u)?.[1];if(!id||events.has(id)||!path(ev.event,'/events/'+id)||!path(ev.competition,'/events/'+id+'/competitions/'+id)||ev.teamId!=='228'||typeof ev.played!=='boolean')throw Error('EVENT_LOG_INVALID:'+key);events.set(id,ev.played);}
   map.set(key,{s,p,a,events,special});ids.add(idKey);
  }
 }
 return map;
}
function reconcile(previous,all=evidence){
 if(previous.report.contract!=='ncaaf-school-snap-chart-v10'||previous.rows.length!==675||previous.schoolOnly.length!==38||previous.sourceConflicts.length!==0)throw Error('BASELINE_INVALID');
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
 if(rows.length+schoolOnly.length!==713||seen.size!==rows.length)throw Error('ROW_ACCOUNTING');
 const report={...previous.report,contract:'ncaaf-school-snap-chart-v11',summary,shadowRows:previous.report.shadowRows+added.length,datedRosterIdentityRows:added.length,datedRosterEventLogStatuses:eventLogCounts,datedRosterJerseyMismatchRows:added.filter(r=>r.providerHistoricalJerseyUnverified).length,datedRosterPositionMismatchRows:added.filter(r=>r.providerHistoricalPositionMismatch).length,pendingRows:schoolOnly.length,schoolOnlyRows:schoolOnly.length,priorLinkRetained:previous.rows.length,schoolRequests:0,espnRequests:0,paidRequests:0};
 return {...previous,report,rows,schoolOnly};
}
if(require.main===module){try{const q=reconcile(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v10.json','utf8')));fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v11.json',JSON.stringify(q));console.log('NCAAF_SCHOOL_SNAP_CHART_V11',JSON.stringify(q.report));console.log('NCAAF_SCHOOL_SNAP_ROSTER_RECOVERY_V11',JSON.stringify(q.rows.filter(r=>r.status===STATUS).map(r=>({name:r.name,date:r.date,playerKey:r.playerKey,providerEventLogStatus:r.providerEventLogStatus,jerseyMismatch:r.providerHistoricalJerseyUnverified}))));console.log('NCAAF_SCHOOL_SNAP_PENDING_V11',JSON.stringify(q.schoolOnly));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={reconcile,validateEvidence,evidence};
