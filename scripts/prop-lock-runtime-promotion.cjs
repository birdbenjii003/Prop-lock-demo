'use strict';
// Approve only explicitly pinned candidate bytes. No network, no automatic pin updates.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const approvals=require('../data/runtime-refresh-promotions-v1.json');
const previousNhl=require('../data/nhl/current-private-20261228-pin.json');
const previousNcaab=require('../data/ncaab/current-private-20261228-pin.json');
const MAX=200_000_000;
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const key=r=>r.playerKey+'|'+r.gameId;
function replacementSelected(sport){
 return sport==='NCAAB' && process.env.PROP_LOCK_BASKETBALL_BASELINE==='2026-12-29';
}
function archiveName(sport){
 return replacementSelected(sport) ? 'ncaab-20261229.json' : sport.toLowerCase()+'.json';
}
function approval(sport){
 if(replacementSelected(sport)){
  const proof=require('../data/ncaab/replacement-private-20261229-proof.json');
  return {sha256:proof.candidateDigest,rows:proof.combinedRows,games:proof.combinedGames,lastDate:'2026-12-28',sourceValidationRun:proof.sourceValidationRun,approvedDate:'2026-12-29'};
 }
 const a=approvals.sports[sport];assert.ok(a,'SPORT_PROMOTION_NOT_APPROVED');
 const p=sport==='NHL'?previousNhl:previousNcaab;
 assert.equal(p.candidateStatus,'VALIDATED_CANDIDATE_PENDING_PROMOTION');
 assert.equal(a.sha256,sport==='NHL'?p.candidateRowsSha256:p.candidateDigest);
 assert.match(a.sha256,/^[0-9a-f]{64}$/);
 assert.equal(a.rows,p.combinedRows);
 assert.equal(a.games,sport==='NHL'?p.priorGames+p.acceptedNewGames:p.combinedGames);
 assert.equal(p.paidRequests,0);assert.equal(p.predictionsEnabled,false);
 return a;
}
function readPrivate(file){
 const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);
 try{const st=fs.fstatSync(fd);assert.ok(st.isFile()&&st.size>0&&st.size<MAX,'PRIVATE_CANDIDATE_SIZE');const b=fs.readFileSync(fd);assert.equal(b.length,st.size);return b;}finally{fs.closeSync(fd);}
}
function verifyBytes(sport,b){
 const a=approval(sport);assert.ok(Buffer.isBuffer(b)&&b.length>0&&b.length<MAX);
 assert.equal(digest(b),a.sha256,'CANDIDATE_DIGEST_NOT_APPROVED');
 const q=JSON.parse(b.toString('utf8'));
 const rows=sport==='NHL'?q:q.rows;
 assert.ok(Array.isArray(rows));assert.equal(rows.length,a.rows);
 assert.equal(new Set(rows.map(key)).size,rows.length);
 assert.equal(new Set(rows.map(r=>r.gameId)).size,a.games);
 assert.equal(rows.reduce((m,r)=>r.date>m?r.date:m,''),a.lastDate);
 if(sport==='NHL'){
  const {valid}=require('./nhl-current-historical.cjs'),{verifiedRecovery}=require('./nhl-goalie-gap-recovery.cjs');
  assert.ok(rows.every(r=>valid(r)||verifiedRecovery(r)));
  const recovered=rows.filter(r=>r.goalieEventRecovery);assert.equal(recovered.length,32);assert.ok(recovered.every(verifiedRecovery));
  assert.equal(new Set(rows.map(r=>r.team)).size,32);
  return {rows};
 }
 assert.ok(Array.isArray(q.games)&&Array.isArray(q.teamEvidence));assert.equal(q.games.length,a.games);
 const ids=new Set(q.games.map(g=>g.id)),teamEvidence=new Map(q.teamEvidence);
 assert.equal(ids.size,a.games);assert.equal(teamEvidence.size,a.games);
 assert.ok(rows.every(r=>r.sport==='NCAAB'&&r.completed===true&&ids.has(r.gameId)));
 assert.ok(q.games.every(g=>teamEvidence.get(g.id)?.status==='RECONCILED'));
 for(const id of ['401823003','401928625'])assert.ok(ids.has(id)&&teamEvidence.has(id),'SCHOOL_RECOVERY_NOT_PRESERVED');
 return {rows,games:q.games,teamEvidence};
}
function privateDirectory(dir){
 fs.mkdirSync(dir,{recursive:true,mode:0o700});const st=fs.lstatSync(dir);
 assert.ok(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'PROMOTION_DIRECTORY_NOT_PRIVATE');
 return dir;
}
function promote(sport,file,dir){
 // Read and validate the entire candidate BEFORE touching the active snapshot.
 const b=readPrivate(file);verifyBytes(sport,b);
 const a=approval(sport),target=path.join(privateDirectory(dir),archiveName(sport));
 if(fs.existsSync(target)){const old=readPrivate(target);assert.equal(digest(old),a.sha256,'EXISTING_RUNTIME_SNAPSHOT_DIFFERENT');return {status:'ALREADY_APPROVED',target,sha256:a.sha256};}
 const tmp=path.join(dir,'.'+sport.toLowerCase()+'-'+crypto.randomBytes(8).toString('hex')+'.tmp');
 let fd;
 try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,b);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  // Atomic no-clobber activation; an unexpected target is never overwritten.
  fs.linkSync(tmp,target);fs.unlinkSync(tmp);
 }finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
 return {status:'APPROVED_PRIVATE_CANDIDATE_ACTIVATED',target,sha256:a.sha256};
}
function loadApproved(sport,dir){
 try{
  const a=approval(sport),file=path.join(dir,archiveName(sport));
  const data=verifyBytes(sport,readPrivate(file));
  if(sport==='NHL'){
   const peers=require('./nhl-trait-peer-archive.cjs').loadPeerArchive();assert.equal(peers.status,'VERIFIED_PEER_ARCHIVE');
   const keys=new Set(data.rows.map(key));assert.ok(peers.rows.every(r=>!keys.has(key(r))));
   data.traitPeerArchive=peers;
  }
  return {data,source:'APPROVED_PRIVATE_REFRESH_CANDIDATE',sourceCounts:{sourceTier:'EXACT_DIGEST_APPROVED_RUNTIME',games:a.games,pinnedAsOf:a.approvedDate??approvals.approvedDate,latestRetainedDate:a.lastDate,normalizedSha256:a.sha256,sourceValidationRun:a.sourceValidationRun??(sport==='NHL'?previousNhl.sourceValidationRun:previousNcaab.sourceValidationRun),limitations:['Validated historical data only; not live game context or calibrated predictions.']}};
 }catch(e){return {reason:'APPROVED_PRIVATE_CANDIDATE_UNAVAILABLE_OR_INVALID'};}
}
if(require.main===module){try{const [sport,file,dir]=process.argv.slice(2);assert.ok(sport&&file&&dir);console.log('PRIVATE_RUNTIME_PROMOTION',JSON.stringify(promote(sport,file,dir)));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={approval,verifyBytes,promote,loadApproved};
