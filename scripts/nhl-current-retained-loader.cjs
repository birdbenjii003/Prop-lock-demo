'use strict';
// Immutable verified source snapshot. No acquisition or fallback within this loader.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const manifest=require('../data/nhl/current-history-20261227-manifest.json');
const DEFAULT_FILE='.nhl-current-history/2026-27.json';
const key=r=>r.playerKey+':'+r.gameId;
function verifyCurrent(raw,m=manifest){
 assert.match(m.normalizedSha256,/^[a-f0-9]{64}$/);
 assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),m.normalizedSha256,'NHL_CURRENT_DIGEST_MISMATCH');
 const q=JSON.parse(raw.toString('utf8'));
 assert.equal(q.schemaVersion,m.schemaVersion);assert.equal(q.source,m.source);
 assert.equal(q.attribution,m.attribution);assert.equal(q.rows.length,m.rows);
 assert.equal(q.overlap.exact,m.openingExact);assert.equal(q.overlap.missing,0);assert.equal(q.overlap.identityConflicts,0);assert.equal(q.overlap.valueConflicts,0);
 assert.deepEqual(q.reports.map(r=>({season:r.season,games:r.completedGames,rows:r.rows,missingTeamRoleSlots:r.missingTeamRoleSlots})),m.seasons);
 // Reuse the original validated schema; the digest pins all normalized contents.
 const valid=require('./nhl-current-historical.cjs').valid;assert.ok(q.rows.every(valid));
 assert.equal(new Set(q.rows.map(key)).size,m.rows);assert.equal(new Set(q.rows.map(r=>r.gameId)).size,m.games);
 assert.equal(q.rows.reduce((a,r)=>r.date>a?r.date:a,''),m.lastDate);
 assert.equal(new Set(q.rows.map(r=>r.team)).size,32);
 return q;
}
function loadCurrent(file=DEFAULT_FILE){
 if(!fs.existsSync(file))return {reason:'NHL_CURRENT_ARCHIVE_NOT_RESTORED'};
 try{
  const st=fs.statSync(file);assert.ok(st.isFile()&&st.size<100000000);
  const q=verifyCurrent(fs.readFileSync(file));
  const peers=require('./nhl-trait-peer-archive.cjs').loadPeerArchive();
  if(peers.status!=='VERIFIED_PEER_ARCHIVE')return {reason:peers.reason??'NHL_PRIOR_PEER_ARCHIVE_UNAVAILABLE'};
  const recovery=require('./nhl-goalie-gap-recovery.cjs').apply(q,manifest);
  const currentKeys=new Set(recovery.rows.map(key));assert.ok(peers.rows.every(r=>!currentKeys.has(key(r))),'NHL_ARCHIVE_SCOPE_OVERLAP');
  return {data:{rows:recovery.rows,traitPeerArchive:peers},source:q.source,sourceCounts:{sourceTier:'PINNED_CURRENT_HISTORICAL',pinnedAsOf:manifest.asOf,games:manifest.games,openingExact:manifest.openingExact,seasons:recovery.seasons,missingTeamRoleSlots:0,originalMissingTeamRoleSlots:32,recoveredGoalieRows:32,goalieGapRecovery:recovery.sourceEvidence,traitPeerSource:peers.status,traitPeerRows:peers.rows.length,traitPeerGames:peers.games,traitPeerReason:null,attribution:q.attribution,limitations:[...q.limitations,...recovery.sourceEvidence.limitations]}};
 }catch(e){return {reason:'NHL_CURRENT_ARCHIVE_VALIDATION_FAILED'};}
}
module.exports={loadCurrent,verifyCurrent,DEFAULT_FILE,manifest};
