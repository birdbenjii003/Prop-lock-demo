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
const {schedule}=require('./ncaaf-source-foundation.cjs');
const {getJson}=require('./prop-lock-ncaaf-season-expansion.cjs');
const items=require('./prop-lock-ncaaf-gamebook-expansion-stage12.json').filter(x=>x.teams['Miami (FL)']);
const root='.ncaaf-miami-recovery';
function select(raw,s,now=Date.now()){
 const q=schedule(raw,{asOf:s.date,now});if(q.status!=='BOUNDED_SCHEDULE')throw Error('SCOREBOARD_INVALID');
 const matches=[];
 for(const g of q.games){
  const e=raw.events.find(x=>x.id===g.id),c=e?.competitions?.[0]?.competitors;
  const f=c?.find(x=>x.team?.id==='57'&&x.team?.displayName==='Florida Gators'),m=c?.find(x=>x.team?.displayName==='Miami Hurricanes');
  if(!f||!m||!/^\d+$/.test(m.team.id)||m.team.id==='57')continue;
  if(Number(f.score)!==s.scores.Florida||Number(m.score)!==s.scores['Miami (FL)'])throw Error('MIAMI_SCOREBOARD_SCORE_CONFLICT');
  matches.push({g,teamId:m.team.id});
 }
 if(matches.length!==1)throw Error('MIAMI_EVENT_NOT_UNIQUE');
 return matches[0];
}
function priorBatch(p,archives){
 const r=p?.report;
 if(r?.contract!=='ncaaf-gamebook-expansion-v12'||r.verifiedOutcomesAdded!==0||r.calibrationVerified!==false||r.projection_enabled!==false||r.ownTeamRecoveryVerified!==true||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||p.reports?.length!==69||p.candidateRows?.length!==2873||r.failures?.length!==2||!items.every(s=>r.failures.some(f=>f.date===s.date&&f.reason==='GAME_NOT_RETAINED')))throw Error('STAGE12_CACHE_REQUIRED');
 const b={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:p.reports},candidateRows:p.candidateRows};validateBatch(b,withExtension(archives));return b;
}
function identify(archives,prior){
 const out=items.map(s=>{
  const year=Number(s.date.slice(0,4)),a=archives[year],file=path.join(a.dir,'scoreboard-'+s.date+'.json'),raw=JSON.parse(fs.readFileSync(file,'utf8')),x=select(raw,s);
  if(prior.report.reports.some(r=>r.gameId===x.g.id))throw Error('OVERLAPPING_STAGE_GAMES');
  const retained=a.games.some(g=>g.id===x.g.id),changed=x.teamId!==s.teams['Miami (FL)'];
  if(retained&&!changed)throw Error('UNEXPECTED_PRIOR_WITHHOLD');
  const corrected={...s,teams:{...s.teams,'Miami (FL)':x.teamId},gameId:x.g.id};
  return {year,raw,corrected,g:x.g,retained,changed};
 });
 if(out.length!==2||new Set(out.map(x=>x.corrected.teams['Miami (FL)'])).size!==1||new Set(out.map(x=>x.g.id)).size!==2)throw Error('CROSS_SEASON_MIAMI_IDENTITY_CONFLICT');
 return out;
}
async function collect(archives,prior,fetcher=fetch){
 if(fs.existsSync(root))throw Error('RECOVERY_ALREADY_PRESENT');
 const out=identify(archives,prior);
 fs.mkdirSync(root);
 for(const x of out){
  console.log('NCAAF_STAGE13_DIAGNOSTIC',JSON.stringify({date:x.g.date,gameId:x.g.id,sourceTeamId:x.corrected.teams['Miami (FL)'],manifestTeamId:items.find(s=>s.date===x.g.date).teams['Miami (FL)'],retained:x.retained,rootCause:x.changed?'MANIFEST_TEAM_ID_MISMATCH':'SUMMARY_NOT_RETAINED'}));
  if(x.retained)continue;
  const dir=path.join(root,String(x.year));fs.mkdirSync(dir);
  const box=await getJson('https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event='+x.g.id,fetcher);
  fs.writeFileSync(path.join(dir,'scoreboard-'+x.g.date+'.json'),JSON.stringify(x.raw));
  fs.writeFileSync(path.join(dir,'game-'+x.g.id+'.json'),JSON.stringify(box));
 }
 fs.writeFileSync(path.join(root,'scope.json'),JSON.stringify(out.map(x=>({date:x.g.date,gameId:x.g.id,retained:x.retained}))));
 return out.map(x=>x.corrected);
}
function finish(archives,prior,input){
 const out=identify(archives,prior),all=withExtension(archives),reports=[],candidateRows=[],failures=[];
 if(!Array.isArray(input)||input.length!==2||new Set(input.map(x=>x.gameId)).size!==2)throw Error('RESULT_SCOPE');
 for(const x of out){
  let a=archives[x.year];
  if(!x.retained){
   const dir=path.join(root,String(x.year)),extra=loadNormalized({dir,dates:[x.g.date]});assertFiles(dir,extra);validateSeason(extra,x.year);
   if(extra.games.length!==1||extra.games[0].id!==x.g.id)throw Error('MIAMI_EXTENSION_SCOPE');
   a={...extra,dir};all[x.year]={...all[x.year],games:[...all[x.year].games,...extra.games],rows:[...all[x.year].rows,...extra.rows]};validateSeason(all[x.year],x.year);
  }
  const m=matchSample(x.corrected,a),r=input.find(v=>v.gameId===x.g.id);
  if(!m||m.g.id!==x.g.id||!r)throw Error('RECOVERY_MATCH_FAILED');
  try{if(r.error)throw Error(r.error);const report=audit(m.g,m.raw,m.rows,r.source),rows=candidates(m.g,m.raw,m.rows,r.source,report);if(!rows.length)throw Error('NO_NONCONFLICTING_CANDIDATES');reports.push({...report,candidateRows:rows.length});candidateRows.push(...rows);}
  catch(e){failures.push({gameId:x.g.id,date:x.g.date,reason:e.message});}
 }
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',reports,schoolPdfRequests:2,failures,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false},candidateRows};
 const q=combine(prior,next,all);q.report={...q.report,contract:'ncaaf-gamebook-expansion-v13',ownTeamRecoveryVerified:true,publicEspnRequests:out.filter(x=>!x.retained).length,archiveExtensionGames:out.filter(x=>!x.retained).length,rootCauses:out.map(x=>({date:x.g.date,reason:x.changed?'MANIFEST_TEAM_ID_MISMATCH':'SUMMARY_NOT_RETAINED'})),floridaDepth:[2024,2025].map(year=>({year,...histories(q.candidateRows.filter(r=>r.team==='57'&&r.date.startsWith(String(year))))}))};
 return q;
}
async function main(){
 const archives=loadArchives(),prior=priorBatch(JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v12.json','utf8')),archives);
 if(process.argv[2]==='collect'){const p=await collect(archives,prior);fs.writeFileSync(process.argv[3],JSON.stringify(p));}
 else if(process.argv[2]==='audit'){const q=finish(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));console.log('NCAAF_GAMEBOOK_STAGE13',JSON.stringify(q.report));if(!q.report.newVerifiedGames)throw Error('NO_GAMES_RECOVERED');fs.writeFileSync('.ncaaf-school-evidence/gamebook-expansion-v13.json',JSON.stringify(q));}
 else throw Error('UNKNOWN_COMMAND');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={select};
