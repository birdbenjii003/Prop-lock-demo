'use strict';
// Private, operator-reviewed references only. A mapping file is not proof of authenticity.
const fs=require('node:fs');
const {SPORTS}=require('./research-evidence-gateway.cjs');
const word=(x,n=160)=>typeof x==='string'&&x.length>0&&x.length<=n&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const empty=status=>({status,resolve:()=>({status:'MAPPING_MISSING'})});
function compileCrosswalk(input){
 if(!input||input.version!==1||!Array.isArray(input.entries)||input.entries.length>2500)return empty('INVALID_CROSSWALK');
 const provider=new Map(),canonical=new Set();
 for(const e of input.entries){
  if(!e||!SPORTS.includes(e.sport)||!['player','team'].includes(e.kind)||!word(e.providerId)||!word(e.canonicalId)||!word(e.providerEvidence,500)||!word(e.canonicalEvidence,500)||e.providerEvidence===e.canonicalEvidence||!day(e.reviewedAt)||!day(e.validThrough)||e.validThrough<e.reviewedAt||!Array.isArray(e.aliases)||e.aliases.length>20||e.aliases.some(a=>!word(a)))return empty('INVALID_CROSSWALK');
  const ids=[e.providerId,...e.aliases],ck=JSON.stringify([e.sport,e.kind,e.canonicalId]);
  if(new Set(ids).size!==ids.length||canonical.has(ck)||ids.some(id=>provider.has(JSON.stringify([e.sport,e.kind,id]))))return empty('AMBIGUOUS_CROSSWALK');
  canonical.add(ck);
  for(const id of ids)provider.set(JSON.stringify([e.sport,e.kind,id]),{canonicalId:e.canonicalId,reviewedAt:e.reviewedAt,validThrough:e.validThrough});
 }
 return {status:'OPERATOR_MAPPING_LOADED',hasCanonical(sport,kind,id){
  // Presence is deliberately independent of review date: an expired or future
  // operator record must not be silently superseded by a candidate.
  return canonical.has(JSON.stringify([sport,kind,id]));
 },resolve(sport,kind,id,at){
  const e=provider.get(JSON.stringify([sport,kind,id]));
  if(!e)return {status:'MAPPING_MISSING'};
  if(!day(at)||at<e.reviewedAt||at>e.validThrough)return {status:'MAPPING_OUTSIDE_REVIEW_WINDOW'};
  return {status:'MAPPING_FOUND',canonicalId:e.canonicalId,reviewedAt:e.reviewedAt,validThrough:e.validThrough};
 }};
}
function loadCrosswalk(file=process.env.PROP_LOCK_IDENTITY_CROSSWALK_FILE){
 if(!file)return empty('CROSSWALK_NOT_CONFIGURED');
 try{const info=fs.statSync(file);if(!info.isFile()||info.size>512*1024)return empty('INVALID_CROSSWALK');return compileCrosswalk(JSON.parse(fs.readFileSync(file,'utf8')));}catch{return empty('INVALID_CROSSWALK');}
}
module.exports={compileCrosswalk,loadCrosswalk};
