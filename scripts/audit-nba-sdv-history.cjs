'use strict';
const assert=require('node:assert/strict');
const {load,audit,choose}=require('./multisport-retained-audit.cjs');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {METHODS}=require('./research-evidence-gateway.cjs');
(async()=>{
 assert.ok(process.env.NBA_PRIVATE_RETAINED_FILE,'Explicit private archive required');
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const snapshot=await load('NBA');assert.ok(snapshot.data,snapshot.reason);
 const r=audit('NBA',snapshot);console.log('NBA_SDV_RESEARCH_AUDIT',JSON.stringify(r));
 assert.equal(r.status,'RETAINED_BOUNDED_INTEGRATION_PASS');assert.equal(r.statCategories.length,11);assert.equal(r.individualReports,33);
 const session=await openRetainedBrain({sports:['NBA']},{loader:async()=>snapshot});assert.equal(session.status,'HISTORICAL_SESSION_OPEN');
 let verified=0;
 for(const {depth,...selection} of choose('NBA',snapshot.data)){
  const req={sport:'NBA',...selection};const report=session.research(req);
  if(report.status==='UNAVAILABLE'||!report.report.historicalReferences.length)continue;
  for(const method of Object.keys(METHODS))assert.deepEqual(session.method({...req,method}).detail,report.details[method]);
  assert.equal(report.projection_enabled,false);verified++;if(verified===3)break;
 }
 assert.equal(verified,3);console.log('NBA_SDV_PRIVATE_BRAIN_PASS',JSON.stringify({verified,requests:0,publicRetention:false,predictionsEnabled:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
