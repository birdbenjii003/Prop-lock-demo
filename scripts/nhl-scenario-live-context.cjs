'use strict';
// Input contract only: no network collection and no authentication of caller-supplied provenance.
// Require explicit evaluation time; never use machine clock in historical research.
const TTL={venue:24*60,availability:60,goalieAssignment:30,powerPlayAssignment:30,teamRest:24*60};
const timestamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x.replace(/Z$/,x.includes('.')?'Z':'.000Z');
const identifier=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const validators={venue:v=>['home','away'].includes(v),availability:v=>['AVAILABLE','OUT','QUESTIONABLE','DOUBTFUL','UNKNOWN'].includes(v),goalieAssignment:v=>['STARTER','RELIEVER','UNCONFIRMED'].includes(v),powerPlayAssignment:v=>['PP1','PP2','NONE','UNCONFIRMED'].includes(v),teamRest:v=>Number.isInteger(v)&&v>=0&&v<=30};
function liveContext(input,{playerKey,team,opponent,asOf,role}){
 const keys=Object.keys(TTL).filter(k=>k!=='goalieAssignment'||role==='GOALIE').filter(k=>k!=='powerPlayAssignment'||role==='SKATER');
 const base={productionEnabled:false,adjustment:null,probability:null,sourceAuthenticated:false,upcomingVerified:false};
 const empty=status=>({...base,status,fields:Object.fromEntries(keys.map(k=>[k,{status,value:null}])),missing:keys});
 if(input==null)return empty('CONTEXT_NOT_SUPPLIED');
 if(typeof input!=='object'||!timestamp(input.evaluatedAt)||!timestamp(input.gameStart)||input.evaluatedAt.slice(0,10)!==asOf||Date.parse(input.evaluatedAt)>=Date.parse(input.gameStart)||input.gameStart.slice(0,10)!==asOf||!identifier(input.gameId)||!identifier(team)||!identifier(opponent)||team===opponent||input.team!==team||input.opponent!==opponent||input.playerKey!==playerKey||!Array.isArray(input.records)||input.records.length>100)return empty('INVALID_CONTEXT_IDENTITY_OR_TIME');
 const now=Date.parse(input.evaluatedAt),fields={};
 for(const key of keys){
  const records=input.records.filter(r=>r?.field===key);
  if(!records.length){fields[key]={status:'MISSING',value:null};continue;}
  const valid=records.filter(r=>r.gameId===input.gameId&&r.team===team&&r.opponent===opponent&&r.playerKey===playerKey&&typeof r.source==='string'&&r.source.trim().length>0&&timestamp(r.observedAt)&&Date.parse(r.observedAt)<=now&&validators[key](r.value));
  if(valid.length!==records.length){fields[key]={status:'INVALID_RECORD',value:null};continue;}
  const fresh=valid.filter(r=>now-Date.parse(r.observedAt)<=TTL[key]*60000);
  if(!fresh.length){fields[key]={status:'STALE',value:null};continue;}
  if(new Set(fresh.map(r=>r.value)).size!==1){fields[key]={status:'CONFLICTING',value:null};continue;}
  const latest=[...fresh].sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt)||a.source.localeCompare(b.source))[0];
  fields[key]={status:'FRESH_UNAUTHENTICATED',value:latest.value,source:latest.source,observedAt:latest.observedAt,ageMinutes:(now-Date.parse(latest.observedAt))/60000};
 }
 return {...base,status:'CONTEXT_SCREENED_NOT_VERIFIED',gameId:input.gameId,evaluatedAt:input.evaluatedAt,gameStart:input.gameStart,fields,missing:keys.filter(k=>fields[k].status!=='FRESH_UNAUTHENTICATED'),limitations:['Freshness and identity checks do not authenticate the source or establish that the scheduled event exists.','Latest historical team must match supplied team; trades require refreshed identity.','UTC date contract is provisional; no in-game or cross-midnight event support.','No live source connected; no scenario adjustment from supplied records.']};
}
module.exports={liveContext,TTL};
