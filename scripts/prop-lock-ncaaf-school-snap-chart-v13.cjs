'use strict';
// Independent public evidence is a comparison layer, never a substitution for
// school counts, provider appearances, raw licensed charting or calibrated inputs.
const fs=require('node:fs');
const {sources}=require('./prop-lock-ncaaf-school-snap-chart-v1.cjs');
const evidence=require('../data/ncaaf/clemson-public-pff-snap-evidence-v1.json');
const role={DE:'DL',DT:'DL',DL:'DL',LB:'LB',S:'DB',CB:'DB',DB:'DB','DB/WR':'DB',DI:'DL',EDGE:'DL'};
const norm=s=>String(s).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/^sherrodcoviljr$/,'sherrodcovil').replace(/^robbillingsiv$/,'robbillings');
const dateSet=new Set(sources.flatMap(s=>s.games.map(g=>s.year+'-'+g[1])));
const status={MATCH:'PFF_PUBLISHED_GAME_COUNT_AGREES',DIFF:'PFF_PUBLISHED_GAME_COUNT_DISAGREES',ABSENT:'PLAYER_NOT_LISTED_IN_PUBLIC_REPORT',SOURCE:'NO_EXPLICIT_INDEPENDENT_GAME_COUNT_SOURCE'};
function host(url,hostname){try{return new URL(url).hostname===hostname;}catch{return false;}}
function verifyEvidence(e){
 if(e.contract!=='clemson-published-snap-source-audit-v1'||e.sourceMatrix.length!==27||e.games.length!==14||e.seasonTotals.length!==2)throw Error('EVIDENCE_SCOPE');
 const matrix=new Map(),games=new Map(),seasons=new Map(),alt=new Map();
 for(const s of e.sourceMatrix){if(!dateSet.has(s.date)||matrix.has(s.date)||!host(s.url,'www.tigernet.com')||!['EXPLICIT_PFF_COUNT_SOURCE','COUNT_ORIGIN_UNSPECIFIED_NOT_INDEPENDENT'].includes(s.classification))throw Error('MATRIX_INVALID');matrix.set(s.date,s);}
 for(const g of e.games){const src=matrix.get(g.date);if(games.has(g.date)||src?.url!==g.url||src.classification!=='EXPLICIT_PFF_COUNT_SOURCE'||g.sourceType!=='PFF_SNAP_COUNTS_EXPLICITLY_ATTRIBUTED')throw Error('GAME_SOURCE_INVALID');
  const map=new Map();for(const o of g.observations){const k=norm(o.name);if(!k||map.has(k)||!['DL','LB','DB'].includes(o.positionGroup)||!Number.isInteger(o.snaps)||o.snaps<0||o.snaps>200)throw Error('GAME_OBSERVATION_INVALID');map.set(k,o);}
  if(map.size<20)throw Error('EMPTY_GAME_REPORT');games.set(g.date,{...g,map});
 }
 if([...matrix.values()].filter(s=>s.classification==='EXPLICIT_PFF_COUNT_SOURCE').length!==games.size)throw Error('SOURCE_COVERAGE');
 for(const s of e.seasonTotals){if(![2024,2025].includes(s.year)||seasons.has(s.year)||s.url!=='https://www.pff.com/grades/ncaa/teams/clemson-tigers/'+s.year)throw Error('SEASON_SOURCE_INVALID');
  const map=new Map();for(const o of s.observations){const k=norm(o.name);if(!k||map.has(k)||!['CB','S','LB','DI','EDGE'].includes(o.pffPosition)||!Number.isInteger(o.defensiveSnaps)||o.defensiveSnaps<1||o.defensiveSnaps>2000)throw Error('SEASON_OBSERVATION_INVALID');map.set(k,o);}seasons.set(s.year,{...s,map});
 }
 for(const o of e.alternativeReports){const key=o.date+'|'+norm(o.name);if(!games.has(o.date)||!games.get(o.date).map.has(norm(o.name))||alt.has(key)||!host(o.url,'www.theclemsoninsider.com')||!Number.isInteger(o.snaps)||o.snaps<0||o.snaps>200)throw Error('ALTERNATIVE_REPORT_INVALID');alt.set(key,o);}
 return {matrix,games,seasons,alt};
}
function reconcile(previous,e=evidence){
 if(previous.report.contract!=='ncaaf-school-snap-chart-v12'||previous.rows.length!==713||previous.schoolOnly.length!==0||previous.sourceConflicts.length!==0||previous.report.pendingRows!==0||previous.report.linkedRows!==512||previous.report.shadowRows!==201||previous.report.canonicalSnapRows!==0||previous.report.independentlyVerifiedRows!==0||previous.report.projection_enabled!==false||previous.report.calibrationVerified!==false)throw Error('BASELINE_INVALID');
 const {matrix,games,seasons,alt}=verifyEvidence(e);
 const rowsByDate=new Map(),schoolTotals=new Map(),seen=new Set(),identity=new Map();
 for(const r of previous.rows){const k=r.date+'|'+norm(r.name),u=r.gameId+'|'+r.team+'|'+r.playerKey,year=Number(r.date.slice(0,4)),skey=year+'|'+norm(r.name);
  if(!matrix.has(r.date)||seen.has(u)||identity.has(k)||r.team!=='228'||!/^ncaaf:espn:\d+$/.test(r.playerKey)||!Number.isInteger(r.individualDefensiveSnaps)||r.individualDefensiveSnaps<=0||!role[r.position]||r.eligibleForCalibration!==false||r.independentSnapChartVerified!==false)throw Error('ROW_BASELINE_INVALID:'+k);
  seen.add(u);identity.set(k,r);const dateRows=rowsByDate.get(r.date)??[];dateRows.push(r);rowsByDate.set(r.date,dateRows);
  const total=schoolTotals.get(skey)??{year,name:r.name,playerKey:r.playerKey,schoolSeasonSnaps:0,schoolRows:0};
  if(total.playerKey!==r.playerKey)throw Error('SEASON_ID_CONFLICT');total.schoolSeasonSnaps+=r.individualDefensiveSnaps;total.schoolRows++;schoolTotals.set(skey,total);
 }
 if(rowsByDate.size!==27)throw Error('GAME_COVERAGE_INVALID');
 const seasonComparisons=[],seasonCounts={MATCH:0,DIFF:0,UNLISTED:0},pffSeasonOnly=[];
 for(const [k,t] of schoolTotals){const s=seasons.get(t.year),p=s.map.get(norm(t.name)),st=!p?'UNLISTED':p.defensiveSnaps===t.schoolSeasonSnaps?'MATCH':'DIFF';seasonCounts[st]++;seasonComparisons.push({...t,pffSeasonSnaps:p?.defensiveSnaps??null,pffPosition:p?.pffPosition??null,source:s.url,status:st,gameLevelEvidence:false});}
 for(const [year,s] of seasons)for(const o of s.observations)if(!schoolTotals.has(year+'|'+norm(o.name)))pffSeasonOnly.push({year,...o,source:s.url});
 const seasonByKey=new Map(seasonComparisons.map(x=>[x.year+'|'+norm(x.name),x])),counts=Object.fromEntries(Object.values(status).map(x=>[x,0])),perGame=new Map(),pffOnly=[],knownDiscrepancies=[];
 const rows=previous.rows.map(r=>{
  const key=r.date+'|'+norm(r.name),g=games.get(r.date),o=g?.map.get(norm(r.name)),a=alt.get(key);
  if(o&&role[r.position]!==o.positionGroup)throw Error('ROLE_CONFLICT:'+key);
  const st=!g?status.SOURCE:!o?status.ABSENT:o.snaps===r.individualDefensiveSnaps?status.MATCH:status.DIFF;
  const pg=perGame.get(r.date)??{date:r.date,gameId:r.gameId,schoolRows:0,matches:0,differences:0,unlisted:0,noExplicitSource:0};
  pg.schoolRows++;pg[st===status.MATCH?'matches':st===status.DIFF?'differences':st===status.ABSENT?'unlisted':'noExplicitSource']++;perGame.set(r.date,pg);counts[st]++;
  const compare={status:st,schoolDefensiveSnaps:r.individualDefensiveSnaps,reportedPffSnaps:o?.snaps??null,source:g?.url??null,scope:'PUBLIC_SECONDARY_REPORT_EXPLICIT_PFF_ATTRIBUTION',alternativePublishedCount:a?.snaps??null,alternativeSource:a?.url??null,publisherDisagreement:a!=null&&o!=null&&a.snaps!==o.snaps,rawPffChartVerified:false};
  const season=seasonByKey.get(Number(r.date.slice(0,4))+'|'+norm(r.name));
  if((r.name==='Wade Woodaz'&&r.date==='2025-09-20')||(r.name==='Zaire Patterson'&&r.date.startsWith('2025-')))knownDiscrepancies.push({name:r.name,date:r.date,...compare,schoolSeasonSnaps:season.schoolSeasonSnaps,pffSeasonSnaps:season.pffSeasonSnaps});
  return {...r,independentPublishedSnapComparison:compare,independentSeasonSnapComparison:{status:season.status,schoolSeasonSnaps:season.schoolSeasonSnaps,pffSeasonSnaps:season.pffSeasonSnaps,source:season.source,gameLevelEvidence:false}};
 });
 for(const g of games.values())for(const o of g.observations)if(o.snaps>0&&!identity.has(g.date+'|'+norm(o.name)))pffOnly.push({date:g.date,...o,source:g.url,status:'NO_MATCHING_POSITIVE_SCHOOL_ROW'});
 if(knownDiscrepancies.length!==4||Object.values(counts).reduce((a,b)=>a+b,0)!==713||rows.length!==713||seasonComparisons.length!==97)throw Error('AUDIT_ACCOUNTING');
 const report={...previous.report,contract:'ncaaf-school-snap-chart-v13',priorLinkRetained:713,independentPublishedSourceGames:games.size,unqualifiedSourceGames:27-games.size,independentPublishedCountComparison:counts,independentPublishedCountMatchedRows:counts[status.MATCH],independentPublishedCountDisagreementRows:counts[status.DIFF],independentPublishedCountUnlistedRows:counts[status.ABSENT],independentPublishedCountNoSourceRows:counts[status.SOURCE],pffPositiveWithoutSchoolRow:pffOnly,independentSeasonCounts:seasonCounts,independentSeasonPlayerCount:seasonComparisons.length,pffSeasonOnly,knownDiscrepancies,independentPublishedPerGame:[...perGame.values()].sort((a,b)=>a.date.localeCompare(b.date)),readiness:{schoolIdentityComplete:true,schoolEvidenceAccounted:true,independentGameCountsComplete:false,rawIndependentGameChartAvailable:false,productionSnapUsageReady:false,calibrationReady:false,reason:'PUBLIC_GAME_REPORT_COVERAGE_AND_COUNT_DISAGREEMENTS'},paidRequests:0,schoolRequests:0,espnRequests:0};
 return {...previous,report,rows,seasonComparisons};
}
if(require.main===module){try{const q=reconcile(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-snap-chart-v12.json','utf8')));fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v13.json',JSON.stringify(q));console.log('NCAAF_SCHOOL_SNAP_CHART_V13',JSON.stringify(q.report));console.log('NCAAF_SCHOOL_SNAP_SEASON_COMPARISONS_V13',JSON.stringify(q.seasonComparisons));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={reconcile,verifyEvidence,evidence,status};
