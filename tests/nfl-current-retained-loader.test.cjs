'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {verifyCurrentCsv,pin}=require('../scripts/nfl-current-retained-loader.cjs');
test('source pin and explicit missing or corrupted archive fail closed',()=>{
 assert.equal(pin.current.games,224);assert.equal(pin.current.latestCompleteWeek,15);
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'nfl-retained-'));try{const f=path.join(d,'current.csv');assert.throws(()=>verifyCurrentCsv(f),/ENOENT/);fs.writeFileSync(f,'corrupted');assert.throws(()=>verifyCurrentCsv(f),/NFL_PINNED_NORMALIZED_ARCHIVE_CHANGED/);}finally{fs.rmSync(d,{recursive:true,force:true});}
});
