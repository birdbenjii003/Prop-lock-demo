'use strict';
const fs=require('node:fs');
const {roleProfile,key}=require('./prop-lock-ncaaf-defensive-role-usage-v1.cjs');
const defensiveStats=new Set(['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries']);
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
function buildRoleEvidence(p,utah){
 if(p?.report?.contract!=='ncaaf-school-participation-gamebook-v2'||utah?.report?.contract!=='ncaaf-utah-season-identity-v2'||!Array.isArray(p.matches)||!Array.isArray(utah.proof))throw Error('INVALID_ROLE_EVIDENCE');
 const roles=new Map(),conflicts=new Set();
 const add=(r,role)=>{
  if(!id(r.gameId)||!id(r.team)||typeof r.playerKey!=='string'||!/^ncaaf:espn:[1-9]\d*$/.test(r.playerKey))throw Error('INVALID_ROLE_IDENTITY');
  const k=key(r);if(conflicts.has(k))return;
  if(roles.has(k)&&roles.get(k)!==role){roles.delete(k);conflicts.add(k);}else roles.set(k,role);
 };
 for(const r of p.matches){if(r.participationRole==='defense')add(r,'DEFENSE_STARTER');else if(r.participationRole==='substitute'&&r.positiveDefenseAction===true)add(r,'LISTED_SUBSTITUTE_DEFENSIVE_BOX');}
 for(const r of utah.proof)if(r.status==='SAME_GAME_EXACT_NORMALIZED'&&r.role==='DEFENSE_STARTER')add({gameId:r.gameId,team:'254',playerKey:'ncaaf:espn:'+r.id},'DEFENSE_STARTER');
 return {status:'VERIFIED_CACHED_SCHOOL_ROLES',roles,conflictingRoleRows:conflicts.size};
}
function loadRoleEvidence(root='.ncaaf-school-evidence'){
 const paths=['participation-gamebook-v2.json','utah-season-identity-v2.json'].map(x=>root+'/'+x);
 if(!paths.every(x=>fs.existsSync(x)))return {status:'ROLE_CACHE_UNAVAILABLE',roles:new Map(),conflictingRoleRows:0};
 try{return buildRoleEvidence(...paths.map(x=>JSON.parse(fs.readFileSync(x,'utf8'))));}catch{return {status:'ROLE_CACHE_INVALID',roles:new Map(),conflictingRoleRows:0};}
}
function defensiveUsage(current,stat,asOf,evidence){
 if(!defensiveStats.has(stat))return null;
 const rows=current.filter(r=>r.completed&&r.categories?.includes('defensive'));
 const roles=evidence?.roles instanceof Map?evidence.roles:new Map();
 const profile=roleProfile(rows,roles,asOf);
 // Never report unrecognized roles as verified and never imply the current role.
 const {roleForecast,...history}=profile;
 return {kind:'HISTORICAL_SCHOOL_ROLE_RESEARCH_ONLY',sourceStatus:evidence?.status??'ROLE_CACHE_UNAVAILABLE',...history,priorRoleContinuity:roleForecast,individualSnaps:null,snapShare:null,currentRoleVerified:false,automaticAdjustment:null,projection_enabled:false,limitation:'Starter and listed substitute evidence is not individual playing time. Unknown games remain unknown; prior role continuity is not current roster confirmation.'};
}
module.exports={buildRoleEvidence,loadRoleEvidence,defensiveUsage};
