'use strict';
const fs=require('node:fs');
const {roleProfile,key}=require('./prop-lock-ncaaf-defensive-role-usage-v1.cjs');
const defensiveStats=new Set(['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive TDs','Defensive Interceptions','Interception Yards','Interception TDs']);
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
// Team pass and rush attempts are opportunity context, not individual playing time.
function opponentWorkload(r,sourceEvidence){
 const s=sourceEvidence?.get(r.gameId);
 if(!s||s.gameId!==r.gameId||s.date!==r.date||!((s.home===r.team&&s.away===r.opponent)||(s.away===r.team&&s.home===r.opponent)))return null;
 const t=s.teams?.[r.opponent],pass=t?.['Team passing attempts'],rush=t?.['Team rushing attempts'];
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=150;
 if(!valid(pass)||!valid(rush)||pass+rush<1||pass+rush>200)return null;
 return {passingAttempts:pass,rushingAttempts:rush,recordedAttempts:pass+rush};
}
function defensiveUsage(current,stat,asOf,evidence,sourceEvidence){
 if(!defensiveStats.has(stat))return null;
 const rows=current.filter(r=>r.completed&&r.date<asOf&&(r.categories?.includes('defensive')||r.categories?.includes('interceptions')));
 const roles=new Map();
 if(evidence?.status==='VERIFIED_CACHED_SCHOOL_ROLES'&&evidence.roles instanceof Map)for(const r of rows){
  const k=key(r),v=evidence.roles.get(k);if(['DEFENSE_STARTER','LISTED_SUBSTITUTE_DEFENSIVE_BOX'].includes(v))roles.set(k,v);
 }
 const profile=roleProfile(rows,roles,asOf);
 // Never report unrecognized roles as verified and never imply the current role.
 const {roleForecast,...history}=profile;
 const byGame=new Map(rows.map(r=>[r.gameId,r])),workload=history.history.map(x=>{const r=byGame.get(x.gameId);return {gameId:x.gameId,date:x.date,opponent:r.opponent,volume:opponentWorkload(r,sourceEvidence)};});
 const paired=workload.filter(x=>x.volume!==null),average=k=>paired.length>=5?paired.reduce((n,x)=>n+x.volume[k],0)/paired.length:null;
 return {opponentWorkload:{kind:'RECORDED_OPPONENT_TEAM_ATTEMPTS_NOT_PLAYER_SNAPS',status:paired.length>=5?'OBSERVED_TEAM_CONTEXT':paired.length?'INSUFFICIENT_TEAM_CONTEXT':'TEAM_CONTEXT_UNAVAILABLE',games:paired.length,missingGames:workload.length-paired.length,averagePassingAttempts:average('passingAttempts'),averageRushingAttempts:average('rushingAttempts'),averageRecordedAttempts:average('recordedAttempts'),history:workload,automaticAdjustment:null},individualSnapStatus:'INDEPENDENT_PLAYER_SNAP_SOURCE_UNAVAILABLE',kind:'HISTORICAL_SCHOOL_ROLE_RESEARCH_ONLY',sourceStatus:evidence?.status??'ROLE_CACHE_UNAVAILABLE',...history,priorRoleContinuity:roleForecast,individualSnaps:null,snapShare:null,currentRoleVerified:false,automaticAdjustment:null,projection_enabled:false,limitation:'Starter and listed substitute evidence is not individual playing time. Unknown games remain unknown; prior role continuity is not current roster confirmation.'};
}
module.exports={buildRoleEvidence,loadRoleEvidence,defensiveUsage,opponentWorkload};

