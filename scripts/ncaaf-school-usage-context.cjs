'use strict';
const fs=require('node:fs');
const {sources}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
// School values remain primary descriptive evidence. Optional secondary comparisons never become calibration inputs.
const availableFrom='2026-12-27'; // conservative date after the archive audit, not an inferred original publication date
const direct='SCHOOL_CHART_SNAP_IDENTITY_LINKED';
const validStatus=new Set([direct,'SCHOOL_CHART_STABLE_SEASON_ID_SHADOW','SCHOOL_CHART_HISTORICAL_ROSTER_ID_SHADOW','SCHOOL_CHART_ROSTER_AND_EXTERNAL_GAME_LOG_ID_SHADOW','SCHOOL_CHART_DATED_ROSTER_ID_SHADOW']);
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
function buildSchoolUsage(cache,{includePublishedComparison=false}={}){
 const p=cache?.report;
 if(p?.contract!=='ncaaf-school-snap-chart-v12'||p.canonicalSnapRows!==0||p.independentlyVerifiedRows!==0||p.projection_enabled!==false||p.calibrationVerified!==false||!Array.isArray(cache.rows)||!Array.isArray(cache.schoolOnly)||!Array.isArray(cache.sourceConflicts)||cache.schoolOnly.length||cache.sourceConflicts.length||p.pendingRows!==0||cache.rows.length!==713||p.linkedRows!==512||p.shadowRows!==201)throw Error('SCHOOL_USAGE_ARCHIVE_INVALID');
 const comparison=includePublishedComparison?require('./prop-lock-ncaaf-school-snap-chart-v13.cjs').reconcile(cache):null;
 const byComparison=comparison?new Map(comparison.rows.map(r=>[key(r),r])):new Map();
 if(comparison&&(byComparison.size!==713||comparison.report.independentPublishedCountMatchedRows!==237||comparison.report.independentPublishedCountDisagreementRows!==126||comparison.report.independentPublishedCountUnlistedRows!==15||comparison.report.independentPublishedCountNoSourceRows!==335||comparison.report.readiness.productionSnapUsageReady!==false))throw Error('SCHOOL_PUBLISHED_COMPARISON_INVALID');
 const byPlayer=new Map(),seen=new Set(),games=new Map(),scope=new Map(),coverage={direct:0,shadow:0,rows:0};
 for(const s of sources)for(const g of s.games)scope.set(s.year+'-'+g[1],{opponent:g[2],url:s.url,sha:s.sha});
 for(const r of cache.rows){
  const s=scope.get(r.date);
  // Older recovered school rows omit the opponent field; use the explicit season game manifest.
  if(!s||r.team!=='228'||r.source!==s.url||r.sourceSha256!==s.sha||r.opponent!=null&&r.opponent!==s.opponent||!id(r.gameId)||!/^ncaaf:espn:[1-9]\d*$/.test(r.playerKey)||typeof r.name!=='string'||!r.name.trim()||!Number.isSafeInteger(r.jersey)||r.jersey<0||r.jersey>99||!validStatus.has(r.status)||!Number.isSafeInteger(r.individualDefensiveSnaps)||r.individualDefensiveSnaps<=0||r.individualDefensiveSnaps>300||r.independentSnapChartVerified!==false||r.eligibleForCalibration!==false||r.publishedAfterSeason!==true||seen.has(key(r)))throw Error('SCHOOL_USAGE_ROW_INVALID:'+r.gameId);
  if(games.has(r.date)&&games.get(r.date)!==r.gameId)throw Error('SCHOOL_USAGE_GAME_CONFLICT');games.set(r.date,r.gameId);seen.add(key(r));
  const directIdentity=r.status===direct;
  coverage[directIdentity?'direct':'shadow']++;coverage.rows++;
  const paired=byComparison.get(key(r));
  if(comparison&&(!paired||paired.individualDefensiveSnaps!==r.individualDefensiveSnaps||paired.name!==r.name||paired.date!==r.date||paired.independentSnapChartVerified!==false||paired.eligibleForCalibration!==false))throw Error('SCHOOL_COMPARISON_IDENTITY_MISMATCH');
  const list=byPlayer.get(r.playerKey)??[];
  list.push({gameId:r.gameId,date:r.date,team:r.team,opponent:s.opponent,playerKey:r.playerKey,schoolReportedDefensiveSnaps:r.individualDefensiveSnaps,source:r.source,sourceSha256:r.sourceSha256,identityStatus:r.status,independentSnapChartVerified:false,eligibleForCalibration:false,schoolSourceConflict:r.schoolBioSnapConflict?.status??null,...(paired?{publicGameCountComparison:paired.independentPublishedSnapComparison,publicSeasonCountComparison:paired.independentSeasonSnapComparison}:{})});byPlayer.set(r.playerKey,list);
 }
 if(games.size!==27||new Set(games.values()).size!==27||coverage.direct!==512||coverage.shadow!==201)throw Error('SCHOOL_USAGE_COVERAGE_INVALID');
 for(const a of byPlayer.values())a.sort(order);
 return {status:'SCHOOL_ARCHIVE_AVAILABLE',availableFrom,byPlayer,coverage:{...coverage,games:games.size},...(comparison?{publishedComparisonCoverage:{games:comparison.report.independentPublishedSourceGames,matched:237,disagreed:126,notListed:15,noQualifiedSource:335,seasonAgreements:40,seasonDisagreements:57,rawIndependentGameChartAvailable:false,productionSnapUsageReady:false,eligibleForCalibration:false}}:{})};
}
function loadSchoolUsage(root='.ncaaf-school-evidence'){
 const p=root+'/school-snap-chart-v12.json';
 if(!fs.existsSync(p))return {status:'SCHOOL_ARCHIVE_UNAVAILABLE',byPlayer:new Map()};
 try{return buildSchoolUsage(JSON.parse(fs.readFileSync(p,'utf8')),{includePublishedComparison:true});}catch{return {status:'SCHOOL_ARCHIVE_INVALID',byPlayer:new Map()};}
}
function schoolUsage(current,asOf,evidence){
 const last=current.at(-1),base={kind:'RETROSPECTIVE_SCHOOL_REPORTED_NOT_INDEPENDENTLY_VERIFIED',availableFrom,sourceStatus:evidence?.status??'SCHOOL_ARCHIVE_UNAVAILABLE',games:0,history:[],currentRoleVerified:false,eligibleForCalibration:false,independentSnapChartVerified:false,individualSnaps:null,snapShare:null,automaticAdjustment:null};
 if(evidence?.status!=='SCHOOL_ARCHIVE_AVAILABLE'||!(evidence.byPlayer instanceof Map))return {...base,status:base.sourceStatus};
 if(asOf<availableFrom)return {...base,status:'SCHOOL_ARCHIVE_NOT_AVAILABLE_AT_CUTOFF'};
 if(!last||last.team!=='228')return {...base,status:'SCHOOL_ARCHIVE_TEAM_NOT_COVERED'};
 const prior=new Map(current.map(r=>[r.gameId,r]));
 const matches=(evidence.byPlayer.get(last.playerKey)??[]).filter(r=>r.team===last.team&&r.date>=current[0].date&&r.date<asOf);
 const history=matches.flatMap(r=>{
  const observed=prior.get(r.gameId);
  if(observed&&(observed.date!==r.date||observed.opponent!==r.opponent||observed.team!==r.team))return [];
  return [{...r,normalizedAppearancePresent:!!observed,identityShadow:r.identityStatus!==direct}];
 });
 const comparison=evidence.publishedComparisonCoverage?{status:'PUBLIC_SECONDARY_RESEARCH_COMPARISON_ONLY',scope:'EXPLICIT_PFF_ATTRIBUTION_NOT_RAW_CHART',matches:history.filter(r=>r.publicGameCountComparison?.status==='PFF_PUBLISHED_GAME_COUNT_AGREES').length,disagreements:history.filter(r=>r.publicGameCountComparison?.status==='PFF_PUBLISHED_GAME_COUNT_DISAGREES').length,notListed:history.filter(r=>r.publicGameCountComparison?.status==='PLAYER_NOT_LISTED_IN_PUBLIC_REPORT').length,noQualifiedSource:history.filter(r=>r.publicGameCountComparison?.status==='NO_EXPLICIT_INDEPENDENT_GAME_COUNT_SOURCE').length,publisherDisagreements:history.filter(r=>r.publicGameCountComparison?.publisherDisagreement).length,rawIndependentGameChartVerified:false,eligibleForCalibration:false,automaticAdjustment:null,limitation:'Agreement of published counts is not independent raw play-chart verification. Disagreements are shown without selecting a winner; missing counts remain unknown.'}:null;
 return {...base,...(comparison?{publishedComparison:comparison}:{}),status:history.length?'SCHOOL_REPORTED_RESEARCH_AVAILABLE':'NO_POSITIVE_SCHOOL_ROWS_FOR_OBSERVED_STINT',games:history.length,history,identityShadowGames:history.filter(r=>r.identityShadow).length,sourceConflictGames:history.filter(r=>r.schoolSourceConflict!==null).length,limitation:'Positive rows only; omitted games are unknown, never zero. No snap-share denominator or verified current workload. School data is retrospective, not a prediction input.'};
}
module.exports={buildSchoolUsage,loadSchoolUsage,schoolUsage,availableFrom};
