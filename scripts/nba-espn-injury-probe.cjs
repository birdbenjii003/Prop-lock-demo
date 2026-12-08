'use strict';
const {nbaProviderFetch}=require('./nba-provider');
const URL='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries';
async function fetchInjuries({fetcher=fetch}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetcher(URL,{signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'});
  if(!r.ok)throw Error('INJURY_HTTP_'+r.status);
  const reader=r.body?.getReader();if(!reader)throw Error('BODY_MISSING');
  const decoder=new TextDecoder();let size=0,body='';
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  return {raw:JSON.parse(body),cors:r.headers.get('access-control-allow-origin'),fetchedAt:new Date().toISOString()};
 }finally{clearTimeout(timer);}
}
function audit(raw,roster,{now=Date.now()}={}){
 const groups=raw?.injuries;
 if(!Array.isArray(groups)||!groups.length)return {status:'UNRECOGNIZED_SCHEMA',rootKeys:Object.keys(raw||{}),publicationEnabled:false};
 const members=new Map((roster?.players||[]).map(p=>[p.id,p]));
 const normalize=v=>typeof v==='string'?v.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
 const statuses={},rowKeys=new Set(),athleteKeys=new Set(),groupKeys=new Set();
 let rows=0,invalidIds=0,missingDates=0,staleDates=0,futureDates=0,matchedRoster=0,nameConflicts=0,missingStatuses=0,invalidGroups=0;
 const seen=new Set();let duplicateIds=0;
 for(const g of groups){
  for(const k of Object.keys(g||{}))groupKeys.add(k);
  if(!Array.isArray(g?.injuries)){invalidGroups++;continue;}
  for(const e of g.injuries){
   rows++;for(const k of Object.keys(e||{}))rowKeys.add(k);for(const k of Object.keys(e?.athlete||{}))athleteKeys.add(k);
   const id=e?.athlete?.id;
   if(typeof id!=='string'||!/^\d+$/.test(id))invalidIds++;
   else{if(seen.has(id))duplicateIds++;seen.add(id);const p=members.get(id);if(p){if(normalize(p.name)&&normalize(p.name)===normalize(e.athlete.displayName))matchedRoster++;else nameConflicts++;}}
   const status=typeof e?.status==='string'&&e.status.trim()?e.status.trim().slice(0,80):null;
   if(!status)missingStatuses++;else statuses[status]=(statuses[status]||0)+1;
   const at=typeof e?.date==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(e.date)?Date.parse(e.date):NaN;
   if(!Number.isFinite(at))missingDates++;else if(at>now)futureDates++;else if(now-at>3600000)staleDates++;
  }
 }
 return {status:rows>0&&!invalidGroups?'DIAGNOSTIC_RESPONSE_OBSERVED':'UNRECOGNIZED_SCHEMA',groups:groups.length,rows,invalidIds,duplicateIds,missingDates,staleDates,futureDates,matchedRoster,nameConflicts,missingStatuses,invalidGroups,statuses,rootKeys:Object.keys(raw),groupKeys:[...groupKeys],rowKeys:[...rowKeys],athleteKeys:[...athleteKeys],gameSpecificAvailabilityVerified:false,publicationEnabled:false};
}
async function main(){
 const {raw,cors,fetchedAt}=await fetchInjuries();
 const roster=await nbaProviderFetch('BOS','roster');
 const result=audit(raw,roster);
 console.log('NBA_ESPN_INJURY_DIAGNOSTIC',JSON.stringify({...result,cors,fetchedAt}));
 if(result.status!=='DIAGNOSTIC_RESPONSE_OBSERVED')throw Error('No recognized injury rows');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={fetchInjuries,audit};
