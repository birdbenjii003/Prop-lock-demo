'use strict';
// Optional source discovery only. One requested game, no retry, no outcome
// imports, no credential logging, and no assumption of cross-provider identity.
const id=x=>/^\d+$/.test(String(x??''))&&!/^0+$/.test(String(x));
function inspect(rows,gameId){
 if(!id(gameId)||!Array.isArray(rows)||rows.length>2000||rows.some(r=>!r||String(r.gameId)!==String(gameId)))throw Error('CFBD_GAME_SCOPE_MISMATCH');
 const out={rows:rows.length,possiblyTruncated:rows.length===2000,rareRows:0,rareStructuredIds:0,fumbleRows:0,interceptionRows:0,distinctRareAthletes:new Set(),distinctRarePlays:new Set()};
 for(const r of rows){
  if(typeof r.statType!=='string')continue;
  const f=/fumbl/i.test(r.statType),i=/intercept/i.test(r.statType);if(!f&&!i)continue;
  out.rareRows++;out.fumbleRows+=Number(f);out.interceptionRows+=Number(i);
  if(id(r.athleteId)&&id(r.playId)&&typeof r.team==='string'&&r.team.trim()&&typeof r.opponent==='string'&&r.opponent.trim()&&r.team!==r.opponent&&Number.isFinite(r.stat)){
   out.rareStructuredIds++;out.distinctRareAthletes.add(String(r.athleteId));out.distinctRarePlays.add(String(r.playId));
  }
 }
 return {...out,distinctRareAthletes:out.distinctRareAthletes.size,distinctRarePlays:out.distinctRarePlays.size,crossProviderIdentityVerified:false,completeParticipationVerified:false,verifiedOutcomesAdded:0,projection_enabled:false};
}
function candidate(archive){
 const games=new Map();for(const r of archive.rows){
  const x=games.get(r.gameId)??{f:false,i:false};
  x.f||=r.stats.Fumbles>0||r.stats['Fumbles Recovered']>0;x.i||=r.stats['Defensive Interceptions']>0;games.set(r.gameId,x);
 }
 return archive.games.find(g=>id(g.id)&&g.status==='FINAL'&&games.get(g.id)?.f&&games.get(g.id)?.i)?.id??null;
}
async function probe({key,gameId,fetcher=fetch}){
 if(typeof key!=='string'||!key.trim())throw Error('CFBD_SECRET_REQUIRED');
 if(!id(gameId))throw Error('CFBD_CANDIDATE_GAME_REQUIRED');
 const url=new URL('https://api.collegefootballdata.com/plays/stats');url.searchParams.set('gameId',String(gameId));
 let r;try{r=await fetcher(url,{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw Error('CFBD_FETCH_FAILED');}
 if(!r.ok||!r.body)throw Error('CFBD_HTTP_'+r.status);
 const reader=r.body.getReader(),chunks=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4*1024*1024){await reader.cancel();throw Error('CFBD_RESPONSE_TOO_LARGE');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 let rows;try{rows=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('CFBD_INVALID_JSON');}
 return {contract:'ncaaf-cfbd-probe-v1',candidateGameId:String(gameId),requests:1,oddsRequests:0,...inspect(rows,gameId)};
}
if(require.main===module){
 const key=process.env.CFBD_API_KEY;
 if(!key){console.error('CFBD_SECRET_REQUIRED');process.exitCode=1;}
 else if(process.env.CFBD_EXPLICIT_PROBE!=='true'){console.error('CFBD_EXPLICIT_PROBE_REQUIRED');process.exitCode=1;}
 else {try{const gameId=candidate(require('./ncaaf-history-expansion.cjs').loadNormalized());probe({key,gameId}).then(a=>console.log('NCAAF_CFBD_PROBE',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}catch{console.error('CFBD_ARCHIVE_CANDIDATE_UNAVAILABLE');process.exitCode=1;}}
}
module.exports={inspect,candidate,probe};
