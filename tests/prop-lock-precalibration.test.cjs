'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {createScheduleRefresher}=require('../scripts/prop-lock-schedule-refresher.cjs');
const {compare}=require('../scripts/prop-lock-nba-offline-continuity.cjs');
const SOURCE='SPORTSDATAVERSE_ESPN_NBA_PRIVATE';
function pack(rows){const bytes=Buffer.from(JSON.stringify({schemaVersion:1,source:SOURCE,rows}));return {bytes,proof:{source:SOURCE,normalizedSha256:crypto.createHash('sha256').update(bytes).digest('hex'),coverage:[{rows:rows.length}]}};}
const a={gameId:'100',playerId:'1',date:'2026-12-26',points:10},b={gameId:'100',playerId:'2',date:'2026-12-26',points:12},c={gameId:'101',playerId:'1',date:'2026-12-27',points:9};
function check(p,q){return compare({priorBytes:p.bytes,priorProof:p.proof,candidateBytes:q.bytes,candidateProof:q.proof});}
test('offline NBA continuity accepts ordering changes only after exact prior digest recovery',()=>{const old=pack([a,b]),next=pack([c,{points:12,date:b.date,playerId:b.playerId,gameId:b.gameId},a]);const r=check(old,next);assert.equal(r.status,'CONTINUITY_MATCHED_REVIEW_REQUIRED');assert.equal(r.newRows,1);assert.equal(r.promotionAllowed,false);assert.equal(r.networkRequests,0);assert.equal(compare({candidateBytes:next.bytes,candidateProof:next.proof}).reason,'PREVIOUS_APPROVED_ARCHIVE_REQUIRED');assert.match(compare({priorBytes:next.bytes,priorProof:old.proof,candidateBytes:next.bytes,candidateProof:next.proof}).reason,/PRIOR_ARCHIVE_DIGEST_MISMATCH/);});
test('changed, missing, late or duplicate prior records withhold candidate',()=>{const old=pack([a,b]);for(const rows of [[a,c],[{...a,points:11},b,c],[a,b,{...b,playerId:'3'}],[a,b,{...c,date:'2026-12-25'}],[a,b,b]])assert.equal(check(old,pack(rows)).status,'CONTINUITY_BLOCKED');});
test('refresh is opt-in, local, bounded, sequential and stops at source rate limit',async()=>{const calls=[],timers=[],env={PROP_LOCK_SCHEDULE_AUTO_REFRESH:'true',PROP_LOCK_SCHEDULE_REFRESH_MINUTES:'15',PROP_LOCK_SCHEDULE_REFRESH_SPORTS:'NFL,NBA,MLB'};const gameDaySource={enabled:()=>true,snapshot:async({sport})=>{calls.push(sport);return sport==='NBA'?{status:'UNAVAILABLE',reason:'SCOREBOARD_RATE_LIMIT_OR_ACCESS',requests:1}:{status:'SCOREBOARD_OBSERVED',requests:1};}};const setTimer=(fn,ms)=>{timers.push({fn,ms});return timers.length;};const off=createScheduleRefresher({gameDaySource,env:{},setTimer});assert.equal(off.start(),false);const invalid=createScheduleRefresher({gameDaySource,env:{...env,PROP_LOCK_SCHEDULE_REFRESH_MINUTES:'1'},setTimer});assert.equal(invalid.start(),false);const s=createScheduleRefresher({gameDaySource,env,setTimer,clearTimer:()=>{}});assert.equal(s.start(),true);assert.equal(s.start(),false);assert.equal(timers[0].ms,0);await timers[0].fn();assert.deepEqual(calls,['NFL','NBA']);assert.equal(timers[1].ms,900000);assert.equal(s.state().paidRequests,0);s.stop();await timers[1].fn();assert.deepEqual(calls,['NFL','NBA']);assert.equal(s.state().active,false);});

test('runtime NBA archive must match approved pinned bytes; never silently falls back',async()=>{const fs=require('node:fs'),os=require('node:os'),path=require('node:path');const {load}=require('../scripts/multisport-retained-audit.cjs');const saved=process.env.NBA_PRIVATE_RETAINED_FILE,dir=fs.mkdtempSync(path.join(os.tmpdir(),'nba-approved-'));try{delete process.env.NBA_PRIVATE_RETAINED_FILE;assert.equal((await load('NBA',{approvedNBA:true})).reason,'NBA_APPROVED_PRIVATE_ARCHIVE_REQUIRED');process.env.NBA_PRIVATE_RETAINED_FILE=path.join(dir,'candidate.json');fs.writeFileSync(process.env.NBA_PRIVATE_RETAINED_FILE,JSON.stringify({schemaVersion:1,source:SOURCE,rows:[a]}));assert.equal((await load('NBA',{approvedNBA:true})).reason,'NBA_APPROVED_ARCHIVE_DIGEST_MISMATCH');}finally{if(saved===undefined)delete process.env.NBA_PRIVATE_RETAINED_FILE;else process.env.NBA_PRIVATE_RETAINED_FILE=saved;fs.rmSync(dir,{recursive:true,force:true});}});

test('December 29 selection uses the combined NCAAB replacement and refuses different bytes',()=>{
 const {approval,verifyBytes}=require('../scripts/prop-lock-runtime-promotion.cjs');
 const previous=process.env.PROP_LOCK_BASKETBALL_BASELINE;
 try{
  process.env.PROP_LOCK_BASKETBALL_BASELINE='2026-12-29';
  const exact=approval('NCAAB');
  assert.equal(exact.games,9096);
  assert.equal(exact.rows,188933);
  assert.equal(exact.sha256,require('../data/ncaab/replacement-private-20261229-proof.json').candidateDigest);
  assert.throws(()=>verifyBytes('NCAAB',Buffer.from('{}')),/CANDIDATE_DIGEST_NOT_APPROVED/);
  assert.equal(approval('NHL').games,1930);
  delete process.env.PROP_LOCK_BASKETBALL_BASELINE;
  assert.equal(approval('NCAAB').games,9061);
 }finally{
  if(previous===undefined)delete process.env.PROP_LOCK_BASKETBALL_BASELINE;
  else process.env.PROP_LOCK_BASKETBALL_BASELINE=previous;
 }
});
