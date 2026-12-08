'use strict';
const {nbaProviderFetch}=require('./nba-provider');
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
// Athlete links are identity evidence only; injury event IDs are never athlete IDs.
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
function audit(raw,roster,{now=Date.now()}={}){
 const groups=raw?.injuries;
 if(!Array.isArray(groups)||!groups.length)return {status:'UNRECOGNIZED_SCHEMA',rootKeys:Object.keys(raw||{}),publicationEnabled:false};
 const members=new Map((roster?.players||[]).map(p=>[p.id,p]));
 const normalize=v=>typeof v==='string'?v.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
 const statuses={},rowKeys=new Set(),athleteKeys=new Set(),groupKeys=new Set();
 let rows=0,invalidIds=0,missingDates=0,staleDates=0,futureDates=0,matchedRoster=0,nameConflicts=0,missingStatuses=0,invalidGroups=0;
 const seen=new Set();let duplicateIds=0,recoveredIds=0,identityConflicts=0,missingDirectIds=0;
 const linkShapes=new Set();
 const feedAt=typeof raw.timestamp==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(raw.timestamp)?Date.parse(raw.timestamp):NaN;
 const feedTimestampStatus=!Number.isFinite(feedAt)?'MISSING_OR_INVALID':feedAt>now?'FUTURE':now-feedAt>3600000?'OLDER_THAN_HOUR':'WITHIN_HOUR';
 for(const g of groups){
  for(const k of Object.keys(g||{}))groupKeys.add(k);
  if(!Array.isArray(g?.injuries)){invalidGroups++;continue;}
  for(const e of g.injuries){
   rows++;for(const k of Object.keys(e||{}))rowKeys.add(k);for(const k of Object.keys(e?.athlete||{}))athleteKeys.add(k);
   const evidence=athleteIdentity(e?.athlete),id=evidence.id;
   if(e?.athlete?.id===undefined)missingDirectIds++;
   if(evidence.reason==='REFERENCE_LINK')recoveredIds++;
   if(evidence.reason==='CONFLICTING_IDS')identityConflicts++;
   for(const shape of evidence.shapes)linkShapes.add(shape);
   if(typeof id!=='string'||!/^\d+$/.test(id))invalidIds++;
   else{if(seen.has(id))duplicateIds++;seen.add(id);const p=members.get(id);if(p){if(normalize(p.name)&&normalize(p.name)===normalize(e.athlete.displayName))matchedRoster++;else nameConflicts++;}}
   const status=typeof e?.status==='string'&&e.status.trim()?e.status.trim().slice(0,80):null;
   if(!status)missingStatuses++;else statuses[status]=(statuses[status]||0)+1;
   const at=typeof e?.date==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(e.date)?Date.parse(e.date):NaN;
   if(!Number.isFinite(at))missingDates++;else if(at>now)futureDates++;else if(now-at>3600000)staleDates++;
  }
 }
 return {status:rows>0&&!invalidGroups?'DIAGNOSTIC_RESPONSE_OBSERVED':'UNRECOGNIZED_SCHEMA',groups:groups.length,rows,invalidIds,missingDirectIds,recoveredIds,identityConflicts,linkShapes:[...linkShapes],feedTimestampStatus,feedTimestamp:Number.isFinite(feedAt)?new Date(feedAt).toISOString():null,entryDateSemantics:'UNVERIFIED',duplicateIds,missingDates,staleDates,futureDates,matchedRoster,nameConflicts,missingStatuses,invalidGroups,statuses,rootKeys:Object.keys(raw),groupKeys:[...groupKeys],rowKeys:[...rowKeys],athleteKeys:[...athleteKeys],gameSpecificAvailabilityVerified:false,publicationEnabled:false};
}
// ESPN NBA team identifiers, explicitly mapped; verify each returned roster independently.
const teamIds=Object.freeze({'1':'ATL','2':'BOS','3':'NOP','4':'CHI','5':'CLE','6':'DAL','7':'DEN','8':'DET','9':'GSW','10':'HOU','11':'IND','12':'LAC','13':'LAL','14':'MIA','15':'MIL','16':'MIN','17':'BKN','18':'NYK','19':'ORL','20':'PHI','21':'PHX','22':'POR','23':'SAC','24':'SAS','25':'OKC','26':'UTA','27':'WAS','28':'TOR','29':'MEM','30':'CHA'});
async function matchTeams(raw,{fetchRoster=nbaProviderFetch,clock=Date.now,limit=4}={}){
 if(!Number.isInteger(limit)||limit<1||limit>4)throw Error('Invalid roster budget');
 const groups=raw?.injuries;
 if(!Array.isArray(groups))throw Error('Missing injury groups');
 const counts=new Map(),athletes=new Map();
 for(const g of groups){
  const key=String(g?.id??'');counts.set(key,(counts.get(key)||0)+1);
  for(const e of Array.isArray(g?.injuries)?g.injuries:[]){const id=athleteIdentity(e?.athlete).id;if(id)athletes.set(id,(athletes.get(id)||0)+1);}
 }
 const eligible=groups.filter(g=>Object.hasOwn(teamIds,String(g?.id??''))&&counts.get(String(g.id))===1&&Array.isArray(g.injuries)&&g.injuries.length);
 const selected=eligible.sort((a,b)=>b.injuries.length-a.injuries.length||String(a.id).localeCompare(String(b.id))).slice(0,limit);
 const results=[];
 const canon=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
 for(const g of selected){
  const team=teamIds[String(g.id)],result={team,rows:g.injuries.length,matched:0,missingRosterId:0,nameConflict:0,ambiguousId:0,teamConflict:0,unresolvedId:0};
  try{
   const roster=await fetchRoster(team,'roster'),now=clock(),at=Date.parse(roster?.fetchedAt);
   if(roster?.provider!=='ESPN'||!Number.isFinite(at)||at>now||now-at>3600000||!Array.isArray(roster.players)||!roster.players.length||roster.players.some(p=>p.team!==team||!/^\d+$/.test(p.id||'')||!canon(p.name))||new Set(roster.players.map(p=>p.id)).size!==roster.players.length)throw Error('Roster unverified');
   const members=new Map(roster.players.map(p=>[p.id,p]));
   for(const e of g.injuries){
    const id=athleteIdentity(e?.athlete).id;
    if(!id){result.unresolvedId++;continue;}
    if(athletes.get(id)!==1){result.ambiguousId++;continue;}
    const nested=e.athlete?.team?.id;
    if(nested!==undefined&&String(nested)!==String(g.id)){result.teamConflict++;continue;}
    const p=members.get(id);
    if(!p){result.missingRosterId++;continue;}
    if(canon(p.name)!==canon(e.athlete.displayName)){result.nameConflict++;continue;}
    result.matched++;
   }
   result.status='ROSTER_COMPARISON_OBSERVED';
  }catch(e){result.status='ROSTER_UNAVAILABLE';}
  results.push(result);
 }
 return {status:'DIAGNOSTIC_ONLY',eligibleTeams:eligible.length,attemptedTeams:results.length,unrecognizedOrDuplicateGroups:groups.filter(g=>!Object.hasOwn(teamIds,String(g?.id??''))||counts.get(String(g.id))!==1).length,results,matched:results.reduce((n,r)=>n+r.matched,0),gameSpecificAvailabilityVerified:false,publicationEnabled:false};
}
async function main(){
 const {raw,cors,fetchedAt}=await fetchInjuries();
 const result=audit(raw,null);
 const teamAudit=await matchTeams(raw);
 console.log('NBA_ESPN_TEAM_MATCH_DIAGNOSTIC',JSON.stringify(teamAudit));
 if(!teamAudit.attemptedTeams||!teamAudit.results.some(r=>r.status==='ROSTER_COMPARISON_OBSERVED'))throw Error('No roster comparison available');
 console.log('NBA_ESPN_INJURY_DIAGNOSTIC',JSON.stringify({...result,cors,fetchedAt}));
 if(result.status!=='DIAGNOSTIC_RESPONSE_OBSERVED')throw Error('No recognized injury rows');
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={fetchInjuries,audit,athleteIdentity,matchTeams};
