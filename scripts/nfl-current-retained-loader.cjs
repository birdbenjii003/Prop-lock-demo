'use strict';
// Integrity check for the privately reproduced retained snapshot.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const pin=require('../data/nfl/current-private-20261227-pin.json');
function verifyCurrentCsv(file){
 const st=fs.statSync(file);assert.ok(st.isFile()&&st.size>0&&st.size<20_000_000,'NFL_PRIVATE_ARCHIVE_INVALID');
 const bytes=fs.readFileSync(file);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),pin.combinedSha256,'NFL_PINNED_NORMALIZED_ARCHIVE_CHANGED');
 return bytes.toString('utf8');
}
module.exports={verifyCurrentCsv,pin};
