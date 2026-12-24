'use strict';
const fs=require('node:fs'),path=require('node:path');
const {loadArchives,matchSample,candidates,histories}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {validateBatch,combine}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
function withExtension(archives){
 const dir='.ncaaf-rivalry-2025',extra=loadNormalized({dir,dates:['2025-11-28']});
 assertFiles(dir,extra);validateSeason(extra,2025);
 if(extra.games.length!==1||extra.games[0].id!=='401752786'||archives[2025].games.some(g=>g.id===extra.games[0].id))throw Error('STAGE8_EXTENSION_REQUIRED');
 const a={...archives,2025:{...archives[2025],games:[...archives[2025].games,...extra.games],rows:[...archives[2025].rows,...extra.rows]}};
 validateSeason(a[2025],2025);return a;
}
const {candidateCoverage}=require('./prop-lock-ncaaf-gamebook-expansion-stage15.cjs');
const fields={interceptions:'Defensive Interceptions',interceptionYards:'Interception Yards',defensiveRecoveries:'Fumbles Recovered'};
const defensive=['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive TDs','Defensive Interceptions','Interception TDs'];
function positive(r){return r?.completed===true&&Array.isArray(r.categories)&&r.categories.includes('defensive')&&defensive.some(k=>Number.isFinite(r.stats?.[k])&&r.stats[k]>0);}
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
function eligibleGames(rows){
 const groups=new Map(),out=new Set();
 for(const r of rows){const k=JSON.stringify([r.team,r.playerKey]),a=groups.get(k)??[];a.push(r);groups.set(k,a);}
 for(const a of groups.values()){a.sort((x,y)=>x.date.localeCompare(y.date));const dates=new Set();for(const r of a){if(dates.has(r.date))throw Error('DUPLICATE_HISTORY_DATE');if(dates.size>=5)out.add(r.gameId);dates.add(r.date);}}
 return out;
}
function targets(archive,rows,reportIds){
 const baseline=eligibleGames(rows),byTeam=new Map(),observed=new Map(),gameById=new Map(archive.games.map(g=>[g.id,g]));
 for(const r of rows){const a=observed.get(r.team)??[];a.push(r);observed.set(r.team,a);}
 for(const r of archive.rows){if(reportIds.has(r.gameId)||!positive(r))continue;const a=byTeam.get(r.team)??[];a.push(r);byTeam.set(r.team,a);}
 const result=[];
 for(const [team,additions] of byTeam){
  const prior=observed.get(team)??[],known=new Set(prior.map(r=>r.playerKey));
  if(prior.length===0)continue;
  // Hypothetical planning uses only already observed identities with positive source action.
  // No candidate stat value is fabricated and the added rows never enter retained evidence.
  const possible=additions.filter(r=>known.has(r.playerKey)),games=[...new Set(possible.map(r=>r.gameId))];
  if(!games.length||games.length>16)continue;
  const gain=[...eligibleGames([...prior,...possible])].filter(g=>!baseline.has(g));
  if(!gain.length)continue;
  result.push({team,existingCandidateGames:new Set(prior.map(r=>r.gameId)).size,potentialAdditionalEligibleGames:gain.length,sourceGames:games.length,efficiency:gain.length/games.length,possibleGames:games.map(id=>{const g=gameById.get(id);return {gameId:id,date:g.date,opponent:g.home===team?g.away:g.home};}).sort((a,b)=>a.date.localeCompare(b.date))});
 }
 return result.sort((a,b)=>b.efficiency-a.efficiency||b.potentialAdditionalEligibleGames-a.potentialAdditionalEligibleGames||a.team.localeCompare(b.team)).slice(0,8);
}
function audit(archives,p){
 const r=p?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v15'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.failures?.length!==0||p.reports?.length!==85||p.candidateRows?.length!==3501)throw Error('STAGE15_CACHE_REQUIRED');
 const batch={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:p.reports},candidateRows:p.candidateRows};validateBatch(batch,archives);
 const ids=new Set(p.reports.map(r=>r.gameId)),rawRows=new Map([2024,2025].flatMap(y=>archives[y].rows.map(r=>[key(r),r]))),positiveRows=[],stats=Object.fromEntries(Object.keys(fields).map(k=>[k,{explicit:0,sourceAlreadyMatches:0,sourceMissing:0,positiveDefenseAction:0}]));
 for(const c of p.candidateRows){const raw=rawRows.get(key(c));if(!raw)throw Error('MISSING_ARCHIVE_IDENTITY');const witness=positive(raw);if(witness)positiveRows.push(c);
  for(const [field,name] of Object.entries(fields)){const s=stats[field];s.explicit++;if(Object.hasOwn(raw.stats,name)){if(raw.stats[name]!==c[field])throw Error('EXISTING_STAT_CONFLICT');s.sourceAlreadyMatches++;}else s.sourceMissing++;if(witness)s.positiveDefenseAction++;}
 }
 const conditionalCoverage=candidateCoverage(positiveRows),coverage=candidateCoverage(p.candidateRows);
 return {contract:'ncaaf-defensive-completion-diagnostic-v1',verifiedCandidateGames:p.reports.length,candidateRows:p.candidateRows.length,positiveDefenseActionRows:positiveRows.length,stats,coverage,conditionalCoverage,targets:[2024,2025].map(year=>({year,teams:targets(archives[year],p.candidateRows.filter(r=>r.date.startsWith(String(year))),ids)})),candidateCoverageReady:coverage.every(r=>r.coverageReady),conditionalCoverageReady:conditionalCoverage.every(r=>r.coverageReady),completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,publicEspnRequests:0,cfbdRequests:0,oddsRequests:0,schoolPdfRequests:0,nextGate:'SOURCE_CONFIRMED_PARTICIPATION_AND_STAT_SEMANTICS',planningOnly:true};
}
if(require.main===module){try{
 const a=withExtension(loadArchives()),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v15.json','utf8')),q=audit(a,p);
 fs.writeFileSync('.ncaaf-school-evidence/defensive-completion-diagnostic-v1.json',JSON.stringify(q));console.log('NCAAF_DEFENSIVE_COMPLETION',JSON.stringify(q));
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={positive,eligibleGames,targets};
