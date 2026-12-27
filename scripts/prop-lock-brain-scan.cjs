'use strict';
// Bounded offline intake. Lines are supplied by the caller, not generated or verified.
const {SPORTS}=require('./research-evidence-gateway.cjs');
const MAX_CANDIDATES=50;
const CONTRACT='prop-lock-brain-scan-v1';
const disabled={projection_enabled:false,marketLineVerified:false,calibrationVerified:false,combinedScore:null,overProbability:null,underProbability:null};
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const word=v=>typeof v==='string'&&v.trim().length>0&&v.length<=100&&v===v.trim();
const candidateFields=new Set(['id','sport','playerKey','playerName','stat','line','role','opponent','pitchingRole','goalieRole']);
const batchFields=new Set(['candidates','asOf','nflThrough']);
const fail=reason=>({contract:CONTRACT,status:'UNAVAILABLE',reason,rows:[],researches:[],...disabled});
// Historical scope is explicit. Never infer a confirmed upcoming role from old games.
function validateRoleScope(c){
 for(const [field,sport,role] of [['pitchingRole','MLB','PITCHER'],['goalieRole','NHL','GOALIE']]){
  if(Object.hasOwn(c,field)&&(c.sport!==sport||c.role!==role||!['STARTER','RELIEVER'].includes(c[field])))return field==='pitchingRole'?'INVALID_PITCHING_ROLE':'INVALID_GOALIE_ROLE';
 }
 return null;
}
function selectedRoleScope(c){
 return Object.fromEntries(['pitchingRole','goalieRole'].filter(k=>Object.hasOwn(c,k)).map(k=>[k,c[k]]));
}
function scanCandidates(brain,input){
 if(!obj(input)||Object.keys(input).some(k=>!batchFields.has(k))||!Array.isArray(input.candidates))return fail('INVALID_SCAN_INPUT');
 const {candidates,asOf,nflThrough}=input;
 if(!candidates.length||candidates.length>MAX_CANDIDATES)return fail('INVALID_BATCH_SIZE');
 // IDs identify input rows, not player identities. Reject ambiguous batch addressing.
 if(candidates.some(c=>!obj(c)||!word(c.id))||new Set(candidates.map(c=>c.id)).size!==candidates.length)return fail('INVALID_OR_DUPLICATE_CANDIDATE_ID');
 const rows=[],researches=[],cache=new Map(),names=new Map();
 const cutoff={asOf,nflThrough};
 for(const c of candidates){
  const base={id:c.id,sport:SPORTS.includes(c.sport)?c.sport:null,marketLineVerified:false,currentRosterVerified:false};
  const reject=(reason,extra={})=>rows.push({...base,status:'UNAVAILABLE',reason,researchIndex:null,...extra});
  if(Object.keys(c).some(k=>!candidateFields.has(k))||!SPORTS.includes(c.sport)||!word(c.stat)||!Number.isFinite(c.line)||(c.sport!=='NCAAF'&&c.line<0)||
    Number(word(c.playerKey))+Number(word(c.playerName))!==1||
    (c.playerKey!==undefined&&!word(c.playerKey))||(c.playerName!==undefined&&!word(c.playerName))||
    (c.role!=null&&!word(c.role))||(c.opponent!=null&&!word(c.opponent))){reject('INVALID_CANDIDATE');continue;}
  const scopeError=validateRoleScope(c);
  if(scopeError){reject(scopeError);continue;}
  const scope=selectedRoleScope(c);
  let playerKey=c.playerKey,resolution='SUPPLIED_PLAYER_KEY';
  if(!playerKey){
   const name=c.playerName.toLowerCase(),nameKey=JSON.stringify([c.sport,name]);
   let search=names.get(nameKey);
   if(!search){search=brain.search({sport:c.sport,query:c.playerName,limit:100,...cutoff});names.set(nameKey,search);}
   if(search.status==='UNAVAILABLE'){reject(search.coverage?.[0]?.reason??search.reason??'PLAYER_SEARCH_UNAVAILABLE');continue;}
   // A truncated search may hide a second exact match.
   if(search.totalMatches!==search.players.length){reject('PLAYER_SEARCH_INCOMPLETE');continue;}
   const matches=search.players.filter(p=>p.name?.toLowerCase()===name);
   if(matches.length!==1){reject(matches.length?'AMBIGUOUS_HISTORICAL_NAME':'EXACT_HISTORICAL_NAME_NOT_FOUND',{matchingPlayerKeys:matches.map(p=>p.playerKey)});continue;}
   playerKey=matches[0].playerKey;resolution='UNIQUE_HISTORICAL_NAME';
  }
  const selection={sport:c.sport,playerKey,stat:c.stat,line:c.line,role:c.role??null,opponent:c.opponent??null,...scope,...cutoff};
  const key=JSON.stringify([selection.sport,playerKey,c.stat,c.line,selection.role,selection.opponent,scope.pitchingRole??null,scope.goalieRole??null]);
  let researchIndex=cache.get(key);
  if(researchIndex===undefined){
   researchIndex=researches.length;
   const result=brain.research(selection);
   researches.push({selection,result});
   cache.set(key,researchIndex);
  }
  const result=researches[researchIndex].result;
  rows.push({...base,playerKey,resolution,stat:c.stat,line:c.line,role:selection.role,opponent:selection.opponent,...scope,...((c.sport==='MLB'&&c.role==='PITCHER'||c.sport==='NHL'&&c.role==='GOALIE')?{roleScopeStatus:Object.keys(scope).length?'EXPLICIT_HISTORICAL_ROLE':'ROLE_SELECTION_REQUIRED',upcomingRoleConfirmed:false}:{}),status:result.status,reason:result.reason??null,researchIndex});
 }
 const statusCounts=Object.create(null);
 for(const row of rows)statusCounts[row.status]=(statusCounts[row.status]??0)+1;
 const unavailable=statusCounts.UNAVAILABLE??0;
 return {contract:CONTRACT,status:unavailable===rows.length?'NO_RESEARCH_AVAILABLE':unavailable?'PARTIAL_SCAN':'SCAN_PROCESSED',asOf:asOf??null,nflThrough:nflThrough??null,
  rows,researches,counts:{submitted:rows.length,unavailable,uniqueResearchExecutions:researches.length,byStatus:statusCounts},
  lineSource:'CALLER_SUPPLIED_UNVERIFIED',identityScope:'HISTORICAL_ONLY',...disabled};
}
module.exports={scanCandidates,MAX_CANDIDATES,validateRoleScope,selectedRoleScope};
