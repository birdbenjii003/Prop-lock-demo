'use strict';
// Free publicly reported observations; no claim of an independent charting feed.
const norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const pos=x=>Number.isSafeInteger(x)&&x>0;
function snapObservation(p,g,official,identity){
 if(p.gameId!==g.id||p.date!==g.date||p.team===p.opponent||![g.home,g.away].includes(p.team)||![g.home,g.away].includes(p.opponent))throw Error('GAME_SCOPE');
 if(!pos(p.playerSnaps)||p.playerSnaps>300||!pos(official)||p.officialOpponentPlays!==official||p.reportedTeamSnaps!==null&&(!pos(p.reportedTeamSnaps)||p.reportedTeamSnaps<p.playerSnaps||p.reportedTeamSnaps>300))throw Error('SNAP_SCOPE');
 if(!norm(p.name)||!Number.isSafeInteger(p.jersey)||p.jersey<0||p.jersey>99||!['MEDIA_REPORTED','MEDIA_REPORTED_PFF'].includes(p.sourceKind)||!['DEFENSE_STARTER','LISTED_SUBSTITUTE'].includes(p.role)||!/^https:\/\//.test(p.source)||!/^\d{4}-\d\d-\d\d$/.test(p.published)||p.published<p.date)throw Error('SOURCE_SCOPE');
 const qualified=identity&&['SAME_GAME_NORMALIZED','STABLE_ID_SCHOOL_PARTICIPATION_SHADOW','CORROBORATED_SAME_GAME_ALIAS_SHADOW'].includes(identity.status)&&/^\d+$/.test(identity.id);
 const share=p.reportedTeamSnaps===null?null:p.playerSnaps/p.reportedTeamSnaps;
 return {...p,identityStatus:identity?.status??'IDENTITY_UNRESOLVED',playerKey:qualified?'ncaaf:espn:'+identity.id:null,identityPriorOnly:identity?.priorOnly??false,reportStatus:qualified?'IDENTITY_LINKED_MEDIA_OBSERVATION':'SOURCE_ONLY_IDENTITY_WITHHELD',reportedSnapShare:share,canonicalSnapShare:null,denominatorState:p.reportedTeamSnaps===null?'NO_SAME_SOURCE_TEAM_DENOMINATOR':p.reportedTeamSnaps!==official?'MEDIA_AND_OFFICIAL_PLAY_TOTALS_DIFFER':'SAME_NUMBER_NOT_PROVEN_SAME_SCOPE',independentSnapVerification:false,eligibleForCalibration:false};
}
function exactGame(p,g,records,rows,shadow){
 const n=norm(p.name),local=records.filter(r=>r.gameId===g.id),hit=local.filter(r=>r.team===p.team&&r.names.has(n)),number=r=>r.jerseys.size===1&&r.jerseys.has(p.jersey);
 if(local.some(r=>r.team!==p.team&&r.names.has(n)&&number(r)))return {status:'CROSS_TEAM_CONFLICT'};
 if(hit.length>1||hit.some(r=>r.notPlayed||r.jerseys.size&&!number(r)))return {status:'SAME_GAME_CONTRADICTION'};
 if(hit.length===1&&number(hit[0])&&rows.filter(r=>r.gameId===g.id&&r.team===p.team&&r.playerId===hit[0].id&&r.playerKey==='ncaaf:espn:'+hit[0].id).length===1)return {status:'SAME_GAME_NORMALIZED',id:hit[0].id};
 const matches=shadow.filter(r=>r.gameId===g.id&&r.date===g.date&&r.team===p.team&&norm(r.name)===n&&r.jersey===p.jersey);
 if(matches.length===1&&(!hit.length||hit[0].id===matches[0].id))return matches[0];
 return {status:'IDENTITY_UNRESOLVED'};
}

// Media spelling "Enoch" is a one-game source alias, not a global fuzzy match.
function resolveSibomana(p,g,records,rows,shadow,seasonRecords=[],seasonRows=[]){
 if(p.gameId!==g.id||g.id!=='401756895'||p.date!==g.date||g.date!=='2025-09-13'||p.team!=='2751'||p.opponent!=='254'||p.jersey!==21||p.name!=='Enock Sibomana'||p.reportedName!=='Enoch Sibomana'||p.role!=='LISTED_SUBSTITUTE'||!p.aliasEvidence||p.aliasEvidence.schoolTackles!==2||p.aliasEvidence.schoolSolo!==1||p.aliasEvidence.schoolAssisted!==1)return {status:'ALIAS_SCOPE_MISMATCH'};
 const variants=r=>r.names.has(norm(p.name))||r.names.has(norm(p.reportedName));
 const scope=[...records,...seasonRecords].filter(r=>r.team===p.team&&variants(r)),ids=new Set(scope.map(r=>r.id));
 if(ids.size>1)return {status:'AMBIGUOUS_SEASON_ID'};
 if(records.some(r=>r.gameId===g.id&&r.team!==p.team&&variants(r)&&r.jerseys.has(p.jersey)))return {status:'CROSS_TEAM_CONFLICT'};
 const cross=records.filter(r=>r.gameId===g.id&&r.team===p.team&&variants(r));
 if(cross.some(r=>r.notPlayed||r.jerseys.size&&! (r.jerseys.size===1&&r.jerseys.has(p.jersey))))return {status:'SAME_GAME_CONTRADICTION'};
 const exact=exactGame(p,g,records,rows,shadow);
 const id=exact.id??(ids.size===1?[...ids][0]:null);
 if(id){
  const target=rows.filter(r=>r.gameId===g.id&&r.team===p.team&&r.playerId===id);
  if(target.length>1)return {status:'DUPLICATE_NORMALIZED_ROW'};
  const stats=target[0]?.stats??{},expected={'Total Tackles':2,'Solo Tackles':1,'Assisted Tackles':1};
  if(Object.entries(expected).some(([k,v])=>Object.hasOwn(stats,k)&&stats[k]!==v))return {status:'SCHOOL_TACKLE_CONFLICT'};
  if(exact.status==='SAME_GAME_NORMALIZED')return {...exact,schoolTacklesCorroborated:stats['Total Tackles']===2,aliasEvidence:p.aliasEvidence};
 }
 if(exact.status!=='IDENTITY_UNRESOLVED')return exact;
 // Same-season stable ID requires two normalized, exact official-name/jersey games.
 if(!id)return {status:'IDENTITY_UNRESOLVED'};
 const good=seasonRecords.filter(r=>r.gameId!==g.id&&r.team===p.team&&r.id===id&&r.names.has(norm(p.name))&&!r.notPlayed&&r.jerseys.size===1&&r.jerseys.has(p.jersey)&&seasonRows.some(x=>x.gameId===r.gameId&&x.team===p.team&&x.playerId===id&&x.playerKey==='ncaaf:espn:'+id));
 if(scope.some(r=>r.jerseys.size&&!(r.jerseys.size===1&&r.jerseys.has(p.jersey))))return {status:'SEASON_JERSEY_CONFLICT'};
 const evidence=[...new Map(good.map(r=>[r.gameId,{gameId:r.gameId,date:r.date}])).values()].sort((a,b)=>a.date.localeCompare(b.date));
 if(evidence.length<2)return {status:'INSUFFICIENT_SEASON_IDENTITY_EVIDENCE',evidence};
 return {status:'STABLE_ID_SCHOOL_PARTICIPATION_SHADOW',id,evidence,priorOnly:evidence.filter(r=>r.date<g.date).length>=2,schoolTacklesCorroborated:false,aliasEvidence:p.aliasEvidence};
}
function participantAudit(raw){
 const all=[...(Array.isArray(raw.plays)?raw.plays:[]),...(Array.isArray(raw.drives?.previous)?raw.drives.previous:[]).flatMap(d=>Array.isArray(d.plays)?d.plays:[])],seen=new Set();let plays=0,withActors=0,maxActors=0,with22=0;
 for(const p of all){if(typeof p.id!=='string'||!p.id||seen.has(p.id))continue;seen.add(p.id);plays++;const n=new Set((Array.isArray(p.participants)?p.participants:[]).map(x=>x.athlete?.id).filter(id=>typeof id==='string'&&/^\d+$/.test(id))).size;if(n)withActors++;maxActors=Math.max(maxActors,n);if(n>=22)with22++;}
 return {plays,withNamedActors:withActors,maxNamedActors:maxActors,playsWithAtLeast22NamedActors:with22,fullOnFieldRosterVerified:false,derivedIndividualSnaps:0};
}
function run(){
 const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs'),manifest=require('./prop-lock-ncaaf-full-fumble-source-usage-v1.json'),sources=require('./prop-lock-ncaaf-defensive-snap-source-v1.json');
 const identity=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/full-fumble-identity-shadow-v2.json','utf8')),prior=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/full-fumble-source-usage-v1.json','utf8')).report;
 if(identity.contract!=='ncaaf-full-fumble-identity-shadow-v2'||identity.pending!==0||identity.shadowIdentityCandidates!==18||identity.canonicalScopesChanged!==0||prior.games!==2||sources.length!==4||new Set(sources.map(p=>JSON.stringify([p.gameId,p.team,norm(p.name),p.jersey]))).size!==4)throw Error('BASELINE_SCOPE');
 const a=loadAll(),results=[],actors=[];
 for(const r of prior.results){
  const src=manifest.find(m=>m.date===r.date);
  const game=r.archiveScope==='RETAINED'?archiveGame(a,r.gameId):{g:{id:r.gameId,date:r.date,home:src.teams[0].id,away:src.teams[1].id},raw:JSON.parse(fs.readFileSync('.ncaaf-fumble-source-extensions/game-'+r.gameId+'.json','utf8')),rows:[]};
  actors.push({gameId:r.gameId,...participantAudit(game.raw)});
  const ts=sourceTeamStats(game.raw,game.g);
  for(const p of sources.filter(x=>x.gameId===r.gameId)){
   const school=src.teams.find(t=>t.id===p.team),opp=src.teams.find(t=>t.id===p.opponent),starter=school.defense.some(([n,j])=>norm(n)===norm(p.name)&&j===p.jersey);
   if(p.role==='DEFENSE_STARTER'&&!starter||p.role==='LISTED_SUBSTITUTE'&&(starter||!p.schoolParticipation?.startsWith(src.url+'#')))throw Error('SCHOOL_ROLE_SCOPE');
   const off=ts?.teams?.[p.opponent],official=opp.usageTotals[0]+opp.usageTotals[1];if(!off||off['Team passing attempts']+off['Team rushing attempts']!==official)throw Error('OFFICIAL_PLAY_TOTAL_CONFLICT');
   const records=indexGame(game.g,game.raw);
   let match;
   if(p.reportedName){
    const season=a[2025],ss=season.games.filter(g=>g.id!==game.g.id&&[g.home,g.away].includes(p.team)).flatMap(g=>{const x=archiveGame(a,g.id);return indexGame(x.g,x.raw).filter(r=>r.team===p.team);});
    match=resolveSibomana(p,game.g,records,game.rows,identity.results,ss,season.rows);
   }else match=exactGame(p,game.g,records,game.rows,identity.results);
   results.push({...snapObservation(p,game.g,official,match),...(p.reportedName?{identityEvidence:match}:{})});
  }
 }
 if(results.length!==sources.length)throw Error('MISSING_SOURCE_GAME');
 const linked=results.filter(r=>r.playerKey),report={contract:'ncaaf-defensive-snap-source-v2',identityPending:results.filter(r=>!r.playerKey).length,games:2,schoolDefensiveStarterSlots:manifest.reduce((n,m)=>n+m.teams.reduce((a,t)=>a+t.defense.length,0),0),reportedRows:results.length,identityLinkedReportedRows:linked.length,linkedStarterRows:linked.filter(r=>r.role==='DEFENSE_STARTER').length,reportedShares:linked.filter(r=>r.reportedSnapShare!==null).length,independentlyVerifiedSnapRows:0,canonicalSnapRows:0,sourceGameCoverage:new Set(results.map(r=>r.gameId)).size,results,actors,publicApiRequests:0,paidRequests:0,canonicalScopesChanged:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,blocker:'NO_COMPLETE_FREE_PLAYER_GAME_DEFENSIVE_SNAP_FEED_VERIFIED',limitations:['Article-reported individual snap counts, not independently verified full charting.','A team official scrimmage-play total is not a substitute for the charting-source snap denominator.','Starter and named event actor status are not snap counts; no missing count inferred.']};
 fs.writeFileSync('.ncaaf-school-evidence/defensive-snap-source-v2.json',JSON.stringify(report));console.log('NCAAF_DEFENSIVE_SNAP_SOURCE_V2',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={snapObservation,exactGame,participantAudit,resolveSibomana};
