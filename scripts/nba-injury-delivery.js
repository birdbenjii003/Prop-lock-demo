'use strict';
// Only consume a deployment-controlled candidate file; never send player identifiers.
function nbaInjuryDelivery({fetcher=fetch,clock=Date.now}={}){
 let cache=null,pending=null,retryAt=0;
 const valid=(x,now)=>x?.schema===1&&x?.kind==='NBA_INJURY_CANDIDATE'&&x.publicationEnabled===false&&typeof x.fetchedAt==='string'&&/Z$/.test(x.fetchedAt)&&Number.isFinite(Date.parse(x.fetchedAt))&&Date.parse(x.fetchedAt)<=now&&now-Date.parse(x.fetchedAt)<3600000&&x.candidate?.audit?.status==='FORMAT_PROBE_ONLY'&&Array.isArray(x.candidate.groups);
 async function load(){
  const now=clock();
  if(cache&&now<cache.until&&valid(cache.value,now))return cache.value;
  if(pending)return pending;
  if(now<retryAt)return null;
  pending=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
   try{
    const res=await fetcher('./data/live/nba-injury-candidate.json',{cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
    if(!res.ok||!res.body?.getReader)throw Error('Source unavailable');
    const reader=res.body.getReader(),decoder=new TextDecoder();let size=0,body='';
    try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1000000){await reader.cancel();throw Error('Oversized candidate');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
    const x=JSON.parse(body),at=clock();
    if(!valid(x,at))throw Error('Stale or invalid candidate');
    cache={value:x,until:Math.min(at+300000,Date.parse(x.fetchedAt)+3600000)};
    return x;
   }catch(e){cache=null;retryAt=clock()+60000;return null;}
   finally{clearTimeout(timer);}
  })();
  try{return await pending;}finally{pending=null;}
 }
 return {load};
}
if(typeof module!=='undefined')module.exports={nbaInjuryDelivery};
