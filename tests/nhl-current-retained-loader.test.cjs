'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loadCurrent,verifyCurrent}=require('../scripts/nhl-current-retained-loader.cjs');
const {load,loadNhlOpening}=require('../scripts/multisport-retained-audit.cjs');
test('missing, corrupt and explicitly requested current archives fail closed',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nhl-retained-test-'));
 const previous=process.env.NHL_CURRENT_RETAINED_FILE;
 try{
  const missing=path.join(dir,'missing.json'),bad=path.join(dir,'bad.json');
  assert.equal(loadCurrent(missing).reason,'NHL_CURRENT_ARCHIVE_NOT_RESTORED');
  fs.writeFileSync(bad,'{}');assert.equal(loadCurrent(bad).reason,'NHL_CURRENT_ARCHIVE_VALIDATION_FAILED');
  assert.throws(()=>verifyCurrent(Buffer.from('{}')),/NHL_CURRENT_DIGEST_MISMATCH/);
  process.env.NHL_CURRENT_RETAINED_FILE=missing;assert.equal((await load('NHL')).reason,'NHL_CURRENT_ARCHIVE_NOT_RESTORED');
  process.env.NHL_CURRENT_RETAINED_FILE=bad;assert.equal((await load('NHL')).reason,'NHL_CURRENT_ARCHIVE_VALIDATION_FAILED');
 }finally{if(previous===undefined)delete process.env.NHL_CURRENT_RETAINED_FILE;else process.env.NHL_CURRENT_RETAINED_FILE=previous;fs.rmSync(dir,{recursive:true,force:true});}
});
test('explicit opening replay remains bounded and labeled',async()=>{
 const x=await loadNhlOpening();assert.equal(x.data.rows.length,14617);assert.equal(x.sourceCounts.sourceTier,'OPENING_ONLY');assert.equal(x.sourceCounts.currentArchiveReason,'NHL_CURRENT_ARCHIVE_NOT_RESTORED');
});
