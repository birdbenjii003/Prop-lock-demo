'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {promote,approval,loadApproved}=require('./prop-lock-runtime-promotion.cjs');
const {load,choose}=require('./multisport-retained-audit.cjs');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const [sport,candidate,dir]=process.argv.slice(2),a=approval(sport);
 assert.equal(promote(sport,candidate,dir).status,'APPROVED_PRIVATE_CANDIDATE_ACTIVATED');
 assert.equal(promote(sport,candidate,dir).status,'ALREADY_APPROVED');
 const bad=path.join(dir,'bad.json');fs.writeFileSync(bad,'{"tampered":true}',{mode:0o600});
 assert.throws(()=>promote(sport,bad,dir),/DIGEST_NOT_APPROVED/);
 assert.throws(()=>approval('NBA'),/NOT_APPROVED/);
 assert.ok(loadApproved('NBA',dir).reason);
 process.env.PROP_LOCK_APPROVED_CANDIDATE_DIR=dir;
 const loaded=await load(sport);assert.ok(loaded.data,loaded.reason);assert.equal(loaded.data.rows.length,a.rows);assert.equal(loaded.sourceCounts.games,a.games);
 const session=await openRetainedBrain({sports:[sport]});
 assert.equal(session.status,'HISTORICAL_SESSION_OPEN');
 let count=0;
 for(const {depth,...q} of choose(sport,loaded.data)){
  const r=session.research({sport,...q});if(!r.report?.historicalReferences?.length)continue;
  assert.equal(r.projection_enabled,false);count++;if(count===3)break;
 }
 assert.equal(count,3);console.log('PRIVATE_RUNTIME_PROMOTION_PASS',JSON.stringify({sport,rows:a.rows,games:a.games,sha256:a.sha256,offlineResearchChecks:count,tamperRejected:true,nbaBlocked:true,paidRequests:0,predictionsEnabled:false}));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
