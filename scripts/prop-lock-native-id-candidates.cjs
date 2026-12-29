'use strict';
// Exact private source candidate bundle, not operator approval or live identity.
const fs=require('node:fs'),crypto=require('node:crypto');
const pin=require('../data/native-id-candidates-20261229-pin.json');
const unknown=status=>({status,resolve:()=>({status:'CANDIDATE_MISSING'})});
const text=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
const id=x=>typeof x==='string'&&/^[1-9]\d{0,11}$/.test(x);
const native={NFL:x=>typeof x==='string'&&/^00-\d{7}$/.test(x)?'id:'+x:null,MLB:x=>id(x)?'mlb:'+x:null};
function compileBytes(bytes,p=pin){
 if(!Buffer.isBuffer(bytes)||bytes.length<1||bytes.length>1024*1024||crypto.createHash('sha256').update(bytes).digest('hex')!==p.normalizedSha256)return unknown('NATIVE_ID_CANDIDATE_DIGEST_MISMATCH');
 let d;try{d=JSON.parse(bytes.toString('utf8'));}catch{return unknown('NATIVE_ID_CANDIDATE_INVALID');}
 if(d.schemaVersion!==1||d.status!=='CANDIDATE_ONLY'||d.sourceDate!==p.sourceDate||!Array.isArray(d.rows)||d.rows.length!==p.rows)return unknown('NATIVE_ID_CANDIDATE_INVALID');
 const index=new Map(),provider=new Set(),counts={NFL:0,MLB:0};
 for(const r of d.rows){
  if(!r||!Object.hasOwn(native,r.sport)||r.provider!=='ESPN'||!id(r.providerId)||!text(r.name))return unknown('NATIVE_ID_CANDIDATE_INVALID');
  const k=native[r.sport](r.nativeId),pk=r.sport+'|'+r.providerId;
  if(!k||index.has(r.sport+'|'+k)||provider.has(pk))return unknown('NATIVE_ID_CANDIDATE_AMBIGUOUS');
  index.set(r.sport+'|'+k,{status:'CANDIDATE_FOUND',athleteId:r.providerId,name:r.name,canonicalId:k});provider.add(pk);counts[r.sport]++;
 }
 if(counts.NFL!==p.counts.NFL||counts.MLB!==p.counts.MLB)return unknown('NATIVE_ID_CANDIDATE_INVALID');
 return {status:'PINNED_NATIVE_ID_CANDIDATES_LOADED',counts,resolve(sport,key){const r=index.get(sport+'|'+key);return r?{...r}:{status:'CANDIDATE_MISSING'};}};
}
function loadNativeCandidates(file=process.env.PROP_LOCK_NATIVE_ID_CANDIDATES_FILE){
 if(!file)return unknown('NATIVE_ID_CANDIDATES_NOT_CONFIGURED');
 try{const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size<1||st.size>1024*1024)return unknown('NATIVE_ID_CANDIDATE_INVALID');const bytes=fs.readFileSync(fd);if(bytes.length!==st.size)return unknown('NATIVE_ID_CANDIDATE_INVALID');return compileBytes(bytes);}finally{fs.closeSync(fd);}}catch{return unknown('NATIVE_ID_CANDIDATE_INVALID');}
}
module.exports={compileBytes,loadNativeCandidates};
