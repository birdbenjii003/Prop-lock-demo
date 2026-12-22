'use strict';
const fs=require('node:fs'),path=require('node:path');
const {ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const {schedule}=require('./ncaaf-source-foundation.cjs');
const {getJson}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {loadArchives,matchSample,candidates,histories}=require('./prop-lock-ncaaf-gamebook-expansion.cjs');
const {audit}=require('./prop-lock-ncaaf-gamebook-turnovers.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {combine,validateBatch}=require('./prop-lock-ncaaf-gamebook-expansion-stage2.cjs');
const sample=require('./prop-lock-ncaaf-gamebook-expansion-stage7.json').find(x=>x.date==='2025-11-28');
const dir='.ncaaf-rivalry-2025',dest='.ncaaf-school-evidence/gamebook-expansion-v8.json';
const base='https://site.api.espn.com/apis/site/v2/sports/football/college-football/';
function select(raw,now=Date.now()){
 const q=schedule(raw,{asOf:sample.date,now});
 if(q.status!=='BOUNDED_SCHEDULE')throw Error('RIVALRY_SCOREBOARD_INVALID');
 const ids=Object.values(sample.teams),g=q.games.filter(g=>ids.includes(g.home)&&ids.includes(g.away));
 if(g.length!==1)throw Error('RIVALRY_EVENT_NOT_UNIQUE');
 return g[0];
}
function diagnose(a){
 if(ALL.includes(sample.date)||a.games.some(g=>g.date===sample.date)||fs.existsSync(path.join(a.dir,'scoreboard-'+sample.date+'.json')))throw Error('UNEXPECTED_ARCHIVE_SCOPE');
 return 'DATE_OUTSIDE_FIXED_2025_COLLECTION_WINDOW';
}
function priorBatch(archives){
 const p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v7.json','utf8')),r=p.report;
 if(r.contract!=='ncaaf-gamebook-expansion-v7'||p.reports.length!==46||p.candidateRows.length!==1882||r.ownTeamRecoveryVerified!==true||r.completeParticipationVerified!==false||r.fullFumbleRecoverySemanticsVerified!==false||r.failures.length!==1||r.failures[0].date!==sample.date||r.failures[0].reason!=='GAME_NOT_RETAINED')throw Error('PRIOR_STAGE7_CACHE_REQUIRED');
 const b={report:{...r,contract:'ncaaf-gamebook-expansion-v1',reports:p.reports},candidateRows:p.candidateRows};validateBatch(b,archives);return b;
}
function extension(archives){
 const a=loadNormalized({dir,dates:[sample.date]});assertFiles(dir,a);validateSeason(a,2025);
 if(a.games.length!==1||archives[2025].games.some(g=>g.id===a.games[0].id))throw Error('RIVALRY_EXTENSION_SCOPE');
 const m=matchSample(sample,{...a,dir});if(!m)throw Error('RIVALRY_MATCH_FAILED');
 return {a,m};
}
async function collect(archives,fetcher=fetch){
 const reason=diagnose(archives[2025]);console.log('NCAAF_RIVALRY_ROOT_CAUSE',reason);
 if(fs.existsSync(dir))throw Error('RIVALRY_ALREADY_PRESENT');
 const raw=await getJson(base+'scoreboard?groups=80&limit=100&dates=20251128',fetcher),g=select(raw);
 const box=await getJson(base+'summary?event='+g.id,fetcher);
 fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'scoreboard-'+sample.date+'.json'),JSON.stringify(raw));fs.writeFileSync(path.join(dir,'game-'+g.id+'.json'),JSON.stringify(box));
 const {m}=extension(archives);return {...sample,gameId:m.g.id};
}
function finish(archives,prior,input){
 const {a,m}=extension(archives);
 if(!Array.isArray(input)||input.length!==1||input[0].gameId!==m.g.id||input[0].error)throw Error('RIVALRY_PDF_INVALID:'+JSON.stringify(input?.[0]?.error??null));
 const r=audit(m.g,m.raw,m.rows,input[0].source),rows=candidates(m.g,m.raw,m.rows,input[0].source,r);
 if(!rows.length)throw Error('NO_NONCONFLICTING_CANDIDATES');
 const expanded={...archives,2025:{...archives[2025],games:[...archives[2025].games,...a.games],rows:[...archives[2025].rows,...a.rows]}};
 validateSeason(expanded[2025],2025);
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',reports:[{...r,candidateRows:rows.length}],schoolPdfRequests:1,failures:[],verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false},candidateRows:rows};
 const q=combine(prior,next,expanded);
 q.report={...q.report,contract:'ncaaf-gamebook-expansion-v8',rootCause:diagnose(archives[2025]),publicEspnRequests:2,archiveExtensionGames:1,ownTeamRecoveryVerified:true,georgia2025Depth:histories(q.candidateRows.filter(r=>r.team==='61'&&r.date.startsWith('2025')))};
 return q;
}
async function main(){
 const archives=loadArchives(),prior=priorBatch(archives);
 if(process.argv[2]==='collect'){const x=await collect(archives);fs.writeFileSync(process.argv[3],JSON.stringify([x]));}
 else if(process.argv[2]==='audit'){const q=finish(archives,prior,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));console.log('NCAAF_GAMEBOOK_STAGE8',JSON.stringify(q.report));fs.writeFileSync(dest,JSON.stringify(q));}
 else throw Error('UNKNOWN_COMMAND');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={select,diagnose};
