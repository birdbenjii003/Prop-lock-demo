'use strict';
// Keep validated cached games intact; use bulk games only for genuinely new game identities.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const pin=require('../data/ncaab/current-private-20261227-pin.json');
const rowKey=r=>r.playerKey+'|'+r.gameId;
function loadBulk(file){
 const st=fs.statSync(file);assert.ok(st.isFile()&&st.size>0&&st.size<200_000_000,'NCAAB_PRIVATE_ARCHIVE_SIZE');
 const bytes=fs.readFileSync(file);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),pin.normalizedSha256,'NCAAB_PRIVATE_ARCHIVE_DIGEST');
 const d=JSON.parse(bytes);assert.equal(d.schemaVersion,1);assert.equal(d.source,'SPORTSDATAVERSE_ESPN_NCAAB_PRIVATE');assert.deepEqual(d.coverage,pin.coverage);assert.equal(d.rows.length,187927);assert.equal(d.games.length,9055);
 assert.equal(new Set(d.games.map(g=>g.id)).size,d.games.length);
 assert.equal(new Set(d.rows.map(rowKey)).size,d.rows.length);
 const teamEvidence=new Map(d.teamEvidence);assert.equal(teamEvidence.size,d.games.length);
 return {...d,teamEvidence};
}
function mergeCached(bulk,archives){
 const gameMap=new Map(bulk.games.map(g=>[g.id,g])),oldByGame=new Map(),oldKeys=new Set(),oldEvidence=new Map();
 for(const arc of archives){
  assert.equal(new Set(arc.rows.map(rowKey)).size,arc.rows.length);
  const grouped=new Map();for(const r of arc.rows){const a=grouped.get(r.gameId)??[];a.push(r);grouped.set(r.gameId,a);}
  for(const [gameId,rows] of grouped){
   const g=gameMap.get(gameId);assert.ok(g&&!oldByGame.has(gameId),'CACHED_GAME_SCOPE_CONFLICT:'+gameId);
   for(const r of rows){assert.ok(r.date===g.date&&r.start===g.start&&((r.team===g.home&&r.opponent===g.away)||(r.team===g.away&&r.opponent===g.home))&&!oldKeys.has(rowKey(r)),'CACHED_ROW_SCOPE_CONFLICT:'+rowKey(r));oldKeys.add(rowKey(r));}
   const t=arc.teamEvidence.get(gameId);assert.ok(t?.date===g.date&&t.status==='RECONCILED','CACHED_TEAM_EVIDENCE_MISSING:'+gameId);
   oldByGame.set(gameId,rows);oldEvidence.set(gameId,t);
  }
 }
 const rows=[...oldByGame.values()].flat(),teamEvidence=new Map(bulk.teamEvidence);
 for(const r of bulk.rows)if(!oldByGame.has(r.gameId))rows.push(r);
 for(const [gameId,ev] of oldEvidence)teamEvidence.set(gameId,ev);
 assert.equal(new Set(rows.map(rowKey)).size,rows.length);
 assert.equal(new Set(rows.map(r=>r.gameId)).size,bulk.games.length);
 assert.equal(teamEvidence.size,bulk.games.length);
 return {rows,games:bulk.games,teamEvidence,preservedCachedGames:oldByGame.size,preservedCachedRows:oldKeys.size};
}
async function loadCurrent(file,recoveryFile,scheduleFile){
 const bulk=loadBulk(file),{batch,DENSE_DATES}=require('./ncaab-history-cache.cjs'),{loadCache}=require('./ncaab-current-cache-research.cjs'),{compare}=require('./audit-ncaab-private-bulk.cjs');
 const prior=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(prior.report.status,'BOUNDED_HISTORY_READY');assert.equal(prior.report.requests,0);
 const current=loadCache({season:2027});assert.equal(current.requests,0);
 const comparisons=[compare(prior,bulk),compare(current,bulk)];assert.deepEqual(comparisons,pin.comparisons,'NCAAB_CACHED_OVERLAP_CHANGED');
 const merged=mergeCached(bulk,[prior,current]);assert.equal(merged.preservedCachedGames,935);assert.equal(merged.preservedCachedRows,20102);
 const {recovery,appendRecovery}=require('./ncaab-school-team-recovery.cjs');
 const extra=recovery(recoveryFile,scheduleFile),complete=appendRecovery(merged,extra);
 assert.equal(complete.games.length,9057);assert.equal(complete.rows.length,187980);assert.equal(complete.teamEvidence.size,9057);
 console.log('NCAAB_SCHOOL_TEAM_RECOVERY_PASS',JSON.stringify({games:2,rows:48,diagnostics:extra.diagnostics,paidRequests:0}));
 return {data:complete,source:'SPORTSDATAVERSE_ESPN_NCAAB_TWO_SEASON_PRIVATE_RETAINED',sourceCounts:{sourceTier:'PINNED_CURRENT_HISTORICAL',games:complete.games.length,bulkRows:bulk.rows.length,priorSeasonGames:6300,currentSeasonGames:2757,currentSeasonLastDate:'2026-12-23',preservedCachedGames:merged.preservedCachedGames,preservedCachedRows:merged.preservedCachedRows,withheldTeamBoxGames:0,recoveredSchoolTeamBoxGames:2,recoveredPlayerRows:48,finalScheduleGamesInSnapshot:9057,attribution:bulk.attribution,fullScheduleCoverageVerified:false}};
}
module.exports={loadBulk,mergeCached,loadCurrent,pin};
