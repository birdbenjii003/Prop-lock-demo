'use strict';
// Candidate-only recovery: previously reviewed cached games win over newer bulk.
// No runtime approval or calibration code is invoked by this module.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const pin=require('../data/ncaab/current-private-20261229-candidate.json');
const {mergeCached}=require('./ncaab-current-private-retained.cjs');
const {recovery,appendRecovery}=require('./ncaab-school-team-recovery.cjs');
const {compare}=require('./audit-ncaab-private-bulk.cjs');
const {createWorkspace}=require('./ncaab-research-workspace.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const key=r=>r.playerKey+'|'+r.gameId;
function loadPinned(file,p=pin){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 let bytes;
 try{const st=fs.fstatSync(fd);assert.ok(st.isFile()&&st.size>0&&st.size<200_000_000,'CANDIDATE_SIZE_INVALID');bytes=fs.readFileSync(fd);assert.equal(bytes.length,st.size);}finally{fs.closeSync(fd);}
 assert.equal(hash(bytes),p.normalizedSha256,'CANDIDATE_DIGEST_MISMATCH');
 const d=JSON.parse(bytes);assert.equal(d.schemaVersion,1);assert.equal(d.source,p.source);
 assert.equal(d.cutoff,p.cutoff);assert.deepEqual(d.assets,p.assets);assert.deepEqual(d.coverage,p.coverage);
 assert.equal(d.rows.length,p.rows);assert.equal(d.games.length,p.games);
 assert.equal(new Set(d.rows.map(key)).size,p.rows);
 const ids=new Set(d.games.map(g=>g.id));assert.equal(ids.size,p.games);
 const evidence=new Map(d.teamEvidence);assert.equal(evidence.size,p.games);assert.equal(d.teamEvidence.length,p.games);
 assert.ok(d.rows.every(r=>ids.has(r.gameId)&&r.completed===true&&r.sport==='NCAAB'));
 assert.ok(d.games.every(g=>evidence.get(g.id)?.status==='RECONCILED'));
 return d;
}
function assemble(bulk,archives,extra,p=pin){
 const comparisons=archives.map(a=>compare(a,bulk));
 assert.deepEqual(comparisons,p.comparisons,'RETAINED_OVERLAP_CHANGED');
 const merged=mergeCached({...bulk,teamEvidence:new Map(bulk.teamEvidence)},archives);
 assert.equal(merged.preservedCachedGames,p.preservedCachedGamesPendingMerge);
 assert.equal(merged.preservedCachedRows,p.comparisons.reduce((n,x)=>n+x.oldRows,0));
 const missing=p.coverage.flatMap(c=>c.missingExamples.map(x=>x.gameId)).sort();
 assert.deepEqual(extra.games.map(g=>g.id).sort(),missing,'GAP_RECOVERY_SCOPE_CHANGED');
 const complete=appendRecovery(merged,extra);
 assert.equal(complete.games.length,p.coverage.reduce((n,c)=>n+c.eligibleScheduleGames,0),'SCHEDULE_COVERAGE_NOT_COMPLETE');
 assert.equal(new Set(complete.games.map(g=>g.id)).size,complete.games.length);
 assert.equal(new Set(complete.rows.map(key)).size,complete.rows.length);
 assert.equal(new Set(complete.rows.map(r=>r.gameId)).size,complete.games.length);
 assert.equal(complete.teamEvidence.size,complete.games.length);
 assert.ok(complete.games.every(g=>complete.teamEvidence.get(g.id)?.status==='RECONCILED'));
 // Exact references to all retained rows and team evidence, not just overlap counts.
 const byGame=new Map(complete.rows.map(r=>[key(r),r]));
 for(const archive of archives){
  for(const r of archive.rows)assert.deepEqual(byGame.get(key(r)),r);
  for(const [id,e] of archive.teamEvidence)assert.deepEqual(complete.teamEvidence.get(id),e);
 }
 return complete;
}
const eligibleReport=r=>Number.isSafeInteger(r?.report?.deepDive?.all?.games)&&r.report.deepDive.all.games>0&&(r.report.traitMatch?.opponentGameContext?.sourceTeamContext?.all?.games??0)>=5;
function auditMethods(data,cutoff){
 const w=createWorkspace({rows:data.rows,teamEvidence:data.teamEvidence}),by=new Map();
 for(const r of data.rows){const a=by.get(r.playerKey)??[];a.push(r);by.set(r.playerKey,a);}
 const players=[...by.values()].map(a=>a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId))).filter(a=>a.at(-1).date>='2026-12-27'&&a.filter(r=>r.date>='2026-08-01').length>=8&&a.some(r=>r.date<'2026-08-01')).sort((a,b)=>b.length-a.length);
 assert.ok(players.length>0,'LATEST_GAME_RESEARCH_SAMPLE_MISSING');
 let methods=0,latestSelections=0;
 for(const [stat,read] of Object.entries(NBA_STATS)){
  let accepted=false;
  for(const a of players.slice(0,50)){
   const last=a.at(-1),q={stat,playerKey:last.playerKey,opponent:last.opponent,line:Math.floor(a.slice(-10).reduce((s,r)=>s+read(r),0)/10)+.5,asOf:cutoff},r=w.run(q);
   if(!eligibleReport(r))continue;
   assert.equal(r.projection_enabled,false);assert.equal(r.calibrationVerified,false);
   for(const method of ['deepDive','scenarios','traitMatch']){assert.deepEqual(w.run({...q,method}).detail,r.report[method]);methods++;}
   latestSelections++;accepted=true;break;
  }
  assert.ok(accepted,'NO_REPLACEMENT_RESEARCH:'+stat);
 }
 return {methods,latestSelections};
}
function savePrivate(file,bytes){
 const dir=path.dirname(path.resolve(file)),st=fs.lstatSync(dir);
 assert.ok(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'PRIVATE_OUTPUT_DIRECTORY_REQUIRED');
 const root=fs.realpathSync(path.join(__dirname,'..')),real=fs.realpathSync(dir);
 assert.ok(real!==root&&!real.startsWith(root+path.sep),'OUTPUT_MUST_BE_OUTSIDE_REPOSITORY');
 if(fs.existsSync(file)){assert.ok(!fs.lstatSync(file).isSymbolicLink()&&(fs.statSync(file).mode&0o077)===0);assert.equal(hash(fs.readFileSync(file)),hash(bytes),'EXISTING_CANDIDATE_DIFFERS');return;}
 const tmp=path.join(dir,'.candidate-'+crypto.randomBytes(8).toString('hex'));
 try{const fd=fs.openSync(tmp,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.linkSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
async function main(){
 const [bulkFile,gapFile,scheduleFile,out]=process.argv.slice(2);assert.ok(bulkFile&&gapFile&&scheduleFile&&out);
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const bulk=loadPinned(bulkFile);
 const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),{loadCache}=require('./ncaab-current-cache-research.cjs');
 const prior=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(prior.report.status,'BOUNDED_HISTORY_READY');assert.equal(prior.report.requests,0);
 const current=loadCache({season:2027});assert.equal(current.requests,0);
 const extra=recovery(gapFile,scheduleFile),data=assemble(bulk,[prior,current],extra),audit=auditMethods(data,bulk.cutoff);
 const bytes=Buffer.from(JSON.stringify({rows:data.rows,games:data.games,teamEvidence:[...data.teamEvidence]}));
 savePrivate(out,bytes);
 console.log('NCAAB_FULL_REPLACEMENT_CANDIDATE',JSON.stringify({status:'VALIDATED_REPLACEMENT_CONTINUITY_UNPROVEN',candidateDigest:hash(bytes),combinedGames:data.games.length,combinedRows:data.rows.length,preservedCachedGames:data.preservedCachedGames,preservedCachedRows:data.preservedCachedRows,recoveredSchoolGames:extra.games.length,recoveredSchoolRows:extra.rows.length,...audit,requestsDuringResearch:0,paidRequests:0,promotionAllowed:false,predictionsEnabled:false,calibrationVerified:false}));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={loadPinned,assemble,auditMethods,savePrivate,eligibleReport};
