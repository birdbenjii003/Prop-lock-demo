'use strict';
(function(root){
const INJURY_URL='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries';
async function fetchInjuries({fetcher=fetch}={}){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetcher(INJURY_URL,{signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'});
  if(!r.ok)throw Error('INJURY_HTTP_'+r.status);
  const reader=r.body?.getReader();if(!reader)throw Error('BODY_MISSING');
  const decoder=new TextDecoder();let size=0,body='';
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();}finally{reader.releaseLock();}
  return {raw:JSON.parse(body),cors:r.headers.get('access-control-allow-origin'),fetchedAt:new Date().toISOString()};
 }finally{clearTimeout(timer);}
}
function athleteIdentity(a){
 const ids=new Set(),shapes=new Set();
 const direct=a?.id;
 if(direct!==undefined){if(typeof direct!=='string'||!/^\d+$/.test(direct))return {id:null,reason:'INVALID_DIRECT_ID',shapes:[]};ids.add(direct);}
 for(const link of Array.isArray(a?.links)?a.links:[]){
  try{
   const u=new URL(link.href);
   if(!['https:','http:'].includes(u.protocol)||u.username||u.password||u.port||!['www.espn.com','espn.com','www.espn.co.uk','espn.co.uk','site.api.espn.com','sports.core.api.espn.com'].includes(u.hostname))continue;
   const path=u.pathname;
   const m=path.match(/^\/nba\/player\/(?:_\/)?id\/(\d+)(?:\/[^/]+)?\/?$/)||path.match(/^\/v2\/sports\/basketball\/leagues\/nba\/athletes\/(\d+)\/?$/);
   if(m){ids.add(m[1]);shapes.add('NBA_ATHLETE_LINK');}
   else shapes.add(path.replace(/\d+/g,'#').split('/').slice(0,5).join('/').slice(0,100));
  }catch(e){/* Malformed link is not identity evidence. */}
 }
 return {id:ids.size===1?[...ids][0]:null,reason:ids.size>1?'CONFLICTING_IDS':ids.size===1?(direct?'DIRECT':'REFERENCE_LINK'):'ID_UNAVAILABLE',shapes:[...shapes]};
}
const teamIds=Object.freeze({'1':'ATL','2':'BOS','3':'NOP','4':'CHI','5':'CLE','6':'DAL','7':'DEN','8':'DET','9':'GSW','10':'HOU','11':'IND','12':'LAC','13':'LAL','14':'MIA','15':'MIL','16':'MIN','17':'BKN','18':'NYK','19':'ORL','20':'PHI','21':'PHX','22':'POR','23':'SAC','24':'SAS','25':'OKC','26':'UTA','27':'WAS','28':'TOR','29':'MEM','30':'CHA'});

const time=s=>typeof s==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
const canon=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
function listing(raw,roster,team,{now=Date.now(),fetchedAt}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,players:[],gameSpecificAvailabilityVerified:false});
 const at=time(raw?.timestamp),retrieved=time(fetchedAt),rt=time(roster?.fetchedAt);
 if(![at,retrieved,rt].every(t=>Number.isFinite(t)&&t<=now&&now-t<3600000)||at>retrieved)return fail('SOURCE_TIME_UNVERIFIED');
 if(!Array.isArray(raw.injuries)||roster?.provider!=='ESPN'||!Array.isArray(roster.players)||!roster.players.length||roster.players.some(p=>p.team!==team||typeof p.id!=='string'||!/^\d+$/.test(p.id)||!canon(p.name))||new Set(roster.players.map(p=>p.id)).size!==roster.players.length)return fail('ROSTER_OR_FEED_UNVERIFIED');
 const groups=raw.injuries.filter(g=>Object.hasOwn(teamIds,String(g?.id))&&teamIds[String(g.id)]===team);
 if(groups.length!==1||!Array.isArray(groups[0].injuries))return fail('TEAM_LISTING_MISSING_OR_AMBIGUOUS');
 const counts=new Map();
 for(const g of raw.injuries){if(!Array.isArray(g?.injuries))return fail('FEED_GROUP_INVALID');for(const e of g.injuries){const id=athleteIdentity(e?.athlete).id;if(id)counts.set(id,(counts.get(id)||0)+1);}}
 const members=new Map(roster.players.map(p=>[p.id,p])),players=[];
 for(const e of groups[0].injuries){
  const id=athleteIdentity(e?.athlete).id,p=members.get(id),nested=e?.athlete?.team?.id,date=time(e?.date);
  if(!p||counts.get(id)!==1||canon(p.name)!==canon(e.athlete.displayName)||(nested!==undefined&&String(nested)!==String(groups[0].id))||!['Out','Day-To-Day','Suspension','Questionable','Doubtful','Probable'].includes(e.status)||!Number.isFinite(date)||date>now)continue;
  players.push({id,name:p.name,status:e.status,entryDate:e.date});
 }
 return {status:'GENERAL_LISTING_ONLY',team,players,withheld:groups[0].injuries.length-players.length,feedTimestamp:raw.timestamp,fetchedAt,expiresAt:Math.min(at+3600000,retrieved+3600000,rt+3600000),gameSpecificAvailabilityVerified:false,entryDateSemantics:'UNVERIFIED'};
}
function reader({fetcher=fetch,clock=Date.now}={}){
 let cached=null,pending=null,retry=0;
 async function load(){
  const now=clock();
  if(cached&&now<cached.until)return cached.value;
  if(pending)return pending;
  if(now<retry)return null;
  pending=(async()=>{try{const v=await fetchInjuries({fetcher});const t=time(v.raw?.timestamp),f=time(v.fetchedAt),n=clock();if(!Number.isFinite(t)||t>f||f>n||n-t>=3600000||!Array.isArray(v.raw.injuries))throw Error('Invalid feed');cached={value:v,until:Math.min(n+300000,t+3600000)};return v;}catch(e){cached=null;retry=clock()+60000;return null;}})();
  try{return await pending;}finally{pending=null;}
 }
 return {load};
}
const api={listing,reader,athleteIdentity};
if(typeof module!=='undefined')module.exports=api;else root.nbaEspnInjury=api;
})(typeof window!=='undefined'?window:null);
