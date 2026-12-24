'use strict';
// Experimental school-source shadow replay, no production stats or selection rule.
const fs=require('node:fs');
const {loadAll,plan}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {positive}=require('./prop-lock-ncaaf-defensive-completion.cjs');
const fields={interceptions:'Defensive Interceptions',interceptionYards:'Interception Yards'};
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
function overlay(rows,candidates,select){
 const map=new Map(candidates.map(c=>[key(c),c]));
 if(map.size!==candidates.length)throw Error('SHADOW_DUPLICATE_CANDIDATE');
 const seen=new Set(),out=[];let selected=0;
 for(const r of rows){
  const stats={...r.stats},c=map.get(key(r));
  for(const name of Object.values(fields))delete stats[name];
  if(c){
   if(seen.has(key(c))||r.date!==c.date)throw Error('SHADOW_IDENTITY_CONFLICT');
   seen.add(key(c));
   for(const [field,name] of Object.entries(fields)){
    if(!Number.isSafeInteger(c[field])||(field==='interceptions'&&c[field]<0)||Math.abs(c[field])>2000||Object.hasOwn(r.stats,name)&&r.stats[name]!==c[field])throw Error('SHADOW_STAT_CONFLICT');
   }
   if(select(r,c)){
    for(const [field,name] of Object.entries(fields))stats[name]=c[field];
    selected++;
   }
  }
  if(Object.keys(stats).length)out.push({...r,stats});
 }
 if(seen.size!==map.size)throw Error('SHADOW_ARCHIVE_IDENTITY_MISSING');
 return {rows:out,selected};
}
function benchmark(a,p,participation){
 plan(a,p);
 if(participation.report?.contract!=='ncaaf-school-participation-gamebook-v2'||participation.report.verifiedOutcomesAdded!==0||participation.report.calibrationVerified!==false||participation.report.projection_enabled!==false||participation.report.parsedGameReports+participation.report.failures.length!==129)throw Error('SHADOW_PARTICIPATION_CACHE_REQUIRED');
 const starters=new Set(participation.matches.filter(x=>x.participationRole==='defense').map(key));
 const results=[];
 for(const [cohort,select] of [['SOURCE_POSITIVE_DEFENSE_ACTION',r=>positive(r)],['OFFICIAL_DEFENSIVE_STARTER',(r,c)=>starters.has(key(c))]]){
  const prior=overlay(a[2024].rows,p.candidateRows.filter(c=>c.date.startsWith('2024')),select),current=overlay(a[2025].rows,p.candidateRows.filter(c=>c.date.startsWith('2025')),select);
  const q=transfer({games:a[2024].games,rows:prior.rows},{games:a[2025].games,rows:current.rows});
  results.push({cohort,shadowRows2024:prior.selected,shadowRows2025:current.selected,measuredScopes:q.results.filter(r=>Object.values(fields).includes(r.stat)&&r.metrics).length,scopes:q.results.filter(r=>Object.values(fields).includes(r.stat))});
 }
 return {contract:'ncaaf-school-shadow-benchmark-v1',results,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,marketLineVerified:false,independentHoldout:false,schoolRequests:0,cfbdRequests:0,oddsRequests:0,limitations:['Two conditional retrospective cohorts; same-game positive action is not a pregame selection rule and official starter lists are historical.','Synthetic lines and unchanged chronological transfer gate; no all-player participation, market settlement, interception TD or fumble recovery promotion.','Archived identity retained in temporary memory only; source values never written to the canonical archive.']};
}
if(require.main===module){try{
 const a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v19.json','utf8')),q=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json','utf8')),b=benchmark(a,p,q);
 console.log('NCAAF_SCHOOL_SHADOW_BENCHMARK',JSON.stringify(b));
 fs.writeFileSync('.ncaaf-school-evidence/school-shadow-benchmark-v1.json',JSON.stringify(b));
}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={overlay};
