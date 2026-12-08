'use strict';
const URL='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries';
async function nbaEspnInjuryProbe({fetcher=fetch,clock=Date.now}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetcher(URL,{signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'});
  if(!response.ok)throw Error('HTTP_'+response.status);
  const reader=response.body?.getReader();if(!reader)throw Error('BODY_MISSING');
  let bytes=0,body='';const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  const raw=JSON.parse(body);
  if(!Array.isArray(raw?.injuries))throw Error('INJURY_GROUPS_MISSING: '+Object.keys(raw||{}).join(','));
  const now=clock(),groups=raw.injuries,shape=new Set(),athleteKeys=new Set(),statuses={},dates={fresh:0,older:0,missing:0,invalid:0},groupKeys=new Set(),ids=new Set();let rows=0,identified=0,duplicateIds=0,emptyGroups=0;
  for(const g of groups){
   for(const k of Object.keys(g||{}))groupKeys.add(k);
   if(!Array.isArray(g?.injuries))throw Error('GROUP_ROWS_MISSING');
   if(!g.injuries.length)emptyGroups++;
   for(const x of g.injuries){
    rows++;for(const k of Object.keys(x||{}))shape.add(k);for(const k of Object.keys(x?.athlete||{}))athleteKeys.add(k);
    const id=x?.athlete?.id;
    if(typeof id==='string'&&/^\d+$/.test(id)){identified++;if(ids.has(id))duplicateIds++;ids.add(id);}
    const status=typeof x?.status==='string'?x.status:'UNRECOGNIZED';statuses[status]=(statuses[status]||0)+1;
    const d=x?.date;
    if(typeof d!=='string')dates.missing++;
    else if(!/(Z|[+-]\d\d:\d\d)$/.test(d)||!Number.isFinite(Date.parse(d))||Date.parse(d)>now)dates.invalid++;
    else if(now-Date.parse(d)<=3600000)dates.fresh++;
    else dates.older++;
   }
  }
  return {status:'SOURCE_SHAPE_OBSERVED',fetchedAt:new Date(now).toISOString(),bytes,groups:groups.length,emptyGroups,rows,identified,duplicateIds,statuses,dates,groupKeys:[...groupKeys],rowKeys:[...shape],athleteKeys:[...athleteKeys],corsHeader:response.headers.get('access-control-allow-origin'),gameSpecificVerified:false,publicationEnabled:false,projection_enabled:false};
 }finally{clearTimeout(timer);}
}
if(require.main===module)nbaEspnInjuryProbe().then(x=>{console.log(JSON.stringify(x));if(!x.groups||!x.rows)throw Error('NO_REAL_INJURY_ROWS');}).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={nbaEspnInjuryProbe};
