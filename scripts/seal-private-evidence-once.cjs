'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),zlib=require('node:zlib'),assert=require('node:assert/strict');
const {loadSchoolUsage}=require('./ncaaf-school-usage-context.cjs'),{loadRoleEvidence}=require('./ncaaf-defensive-usage-context.cjs');
const school=loadSchoolUsage(),role=loadRoleEvidence();
assert.equal(school.status,'SCHOOL_ARCHIVE_AVAILABLE');assert.equal(school.coverage.rows,713);assert.equal(school.coverage.games,27);
assert.equal(role.status,'VERIFIED_CACHED_SCHOOL_ROLES');assert.equal(role.roles.size,4541);assert.equal(role.conflictingRoleRows,0);
const plain=Buffer.from(JSON.stringify({schemaVersion:1,source:'PRIOR_VALIDATED_SCHOOL_EVIDENCE_CACHE',school:{...school,byPlayer:[...school.byPlayer]},role:{...role,roles:[...role.roles]},predictionsEnabled:false,calibrationVerified:false}));
const compressed=zlib.gzipSync(plain,{level:9}),key=crypto.randomBytes(32),iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv),ct=Buffer.concat([cipher.update(compressed),cipher.final()]);
const wrapped=crypto.publicEncrypt({key:`-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAoh88M+Z4jmdKcFut7A3H
WUfu/a/MYMgxB1ABmuhHHV819zThwU4/9Ul1e7uFFy7tRvdu/LjtIyOcAgCp6swZ
yZIJNE8NAIIFffa88wzI97FTM+Vz4pXvBcO5dM5pUSEOcDbiHMT3lCWg6pF28Zdo
xNJqFmOIr2H6a3NqfTPVV9e40117Vb3cnv9pLnfjBpg028EXl6TzixuiSassHFAO
aIV3CKO9K/RGsU7Xej2weO69b6mEaWbbUg2gMlrYf9+wLWdmQoRz3BGRnmzmU5nI
wsxfftmafCM3atkOcA0G14ZVhRs9n3kCh/+jjj25tY2sSGYXIXPaJYL3llT4rtlP
FrLFakINQ49lw7zoj3xo5gbL85o5F0C5wvsrIg7BEynUggsbwoEt5EzfvgKm9pwq
fbuRO6QYJs+B9P6QLEZla0+1uLpE5D/+Fs9MsAcvIkgLmOfl3C6NY608qut38Is6
rFH5HinX28aEYry6DXmMOV5P9SlL0HS5mydiObyV/Sz/AgMBAAE=
-----END PUBLIC KEY-----
`,oaepHash:'sha256',padding:crypto.constants.RSA_PKCS1_OAEP_PADDING},key);
const envelope=JSON.stringify({v:1,key:wrapped.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ct:ct.toString('base64')});
const b=Buffer.from(envelope).toString('base64'),parts=b.match(/.{1,1000}/g);
console.log('SEALED_CACHE_TRANSFER_METADATA',JSON.stringify({parts:parts.length,sha256:crypto.createHash('sha256').update(envelope).digest('hex'),schoolRows:713,roleRows:4541,plaintextPublished:false,paidRequests:0}));
parts.forEach((p,i)=>console.log('SEALED_CACHE_PART '+i+' '+p));
