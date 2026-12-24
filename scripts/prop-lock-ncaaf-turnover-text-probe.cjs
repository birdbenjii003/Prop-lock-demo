'use strict';
// Read-only grammar diagnostic, no identity substitutions or outcome changes.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {plays}=require('./prop-lock-ncaaf-turnover-identity-v1.cjs');
function grammar(events){
 const groups={},samples={};
 for(const p of events){
  if(!/\bintercept(?:ed|ion|s)\b/i.test(p.text+' '+p.type))continue;
  const t=p.text,tag=p.conflict?'DUPLICATE_CONFLICT':/\b(?:intercepted|interception)\s+by\s+/i.test(t)?'EXPLICIT_BY':/\bintercept(?:ed|ion|s)\b/i.test(t)?'OTHER_TEXT':'TYPE_ONLY';
  groups[tag]=(groups[tag]??0)+1;
  (samples[tag]??=[]);if(samples[tag].length<8)samples[tag].push({text:t.slice(0,300),type:p.type});
 }
 return {groups,samples};
}
if(require.main===module)try{
 const a=loadAll(),q=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-roster-identity-probe-v2.json','utf8'));
 if(q.report.contract!=='ncaaf-school-roster-identity-probe-v2'||q.results.length!==102||q.report.matchedReports!==102)throw Error('CROSSWALK_REQUIRED');
 const x=grammar(q.results.flatMap(r=>plays(archiveGame(a,r.gameId).raw)));
 console.log('NCAAF_INTERCEPTION_GRAMMAR',JSON.stringify({games:102,...x,sourceRequests:0,verifiedOutcomesAdded:0,projection_enabled:false}));
}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={grammar};
