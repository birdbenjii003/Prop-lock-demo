'use strict';
const assert=require('node:assert/strict');
const {load,audit}=require('./multisport-retained-audit.cjs');
async function main(){
 const sport=process.argv[2];assert.ok(['NBA','MLB'].includes(sport));
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const snapshot=await load(sport);assert.ok(!snapshot.reason,snapshot.reason);
 const result=audit(sport,snapshot);
 console.log('MULTISPORT_RECOVERY_ACCEPTANCE',JSON.stringify(result));
 assert.equal(result.status,'RETAINED_BOUNDED_INTEGRATION_PASS');
 const expected=sport==='NBA'?11:17;
 assert.equal(result.statCategories.length,expected,'Missing supported stat categories');
 assert.ok(result.historicalReady>=expected,'Insufficient historical reference cases');
 assert.equal(result.individualReports,expected*3);
 assert.equal(result.requests,0);assert.equal(result.predictionsEnabled,false);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
