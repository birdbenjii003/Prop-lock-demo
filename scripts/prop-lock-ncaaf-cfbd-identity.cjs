'use strict';
// Reconcile one known game. No cross-provider join unless exact game/team,
// player ID/name and play/time evidence agree. No participation inference.
const fs=require('node:fs'),path=require('node:path');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {inspect}=require('./ncaaf-source-foundation.cjs');
const GAME='401752815';
const id=x=>/^\d+$/.test(String(x??''))&&!/^0+$/.test(String(x));
const name=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const integer=x=>typeof x==='number'&&Number.isSafeInteger(x);
function gameIdentity(game,raw,external){
 if(inspect(raw,game).status!=='SOURCE_BOX_IDENTITY_VERIFIED'||!Array.isArray(external)||external.length!==1)throw Error('GAME_SOURCE_SCOPE_MISMATCH');
 const q=external[0],s=raw.header.competitions[0].competitors;
 const h=s.find(x=>x.homeAway==='home'),a=s.find(x=>x.homeAway==='away');
 if(!q||String(q.id)!==game.id||q.completed!==true||q.season!==Number(game.date.slice(0,4))||!Number.isFinite(Date.parse(q.startDate))||Date.parse(q.startDate)!==Date.parse(game.start)||String(q.homeId)!==game.home||String(q.awayId)!==game.away||!integer(q.homePoints)||!integer(q.awayPoints)||q.homePoints!==Number(h.score)||q.awayPoints!==Number(a.score)||!name(q.homeTeam)||!name(q.awayTeam)||name(q.homeTeam)===name(q.awayTeam))throw Error('CROSS_PROVIDER_GAME_IDENTITY_CONFLICT');
 return {gameId:game.id,season:q.season,home:game.home,away:game.away,homeLabel:q.homeTeam,awayLabel:q.awayTeam};
}
function playIndex(raw){
 const map=new Map(),bad=new Set();
 for(const d of [...(Array.isArray(raw?.drives?.previous)?raw.drives.previous:[]),...(raw?.drives?.current?[raw.drives.current]:[])])for(const p of Array.isArray(d?.plays)?d.plays:[]){
  if(!id(p?.id))continue;
  const k=String(p.id),old=map.get(k);
  if(old&&(old.period?.number!==p.period?.number||old.clock?.displayValue!==p.clock?.displayValue))bad.add(k);else if(!old)map.set(k,p);
 }
 for(const k of bad)map.delete(k);
 return map;
}
function clockSeconds(x){
 if(typeof x==='string'){const m=x.match(/^(\d{1,2}):(\d{2})$/);return m&&Number(m[2])<60?Number(m[1])*60+Number(m[2]):null;}
 if(x&&integer(x.minutes)&&integer(x.seconds)&&x.minutes>=0&&x.seconds>=0&&x.seconds<60)return x.minutes*60+x.seconds;
 return null;
}
function playMatch(p,r){
 const time=clockSeconds(p?.clock?.displayValue),externalTime=clockSeconds(r.clock);
 return !!p&&integer(r.period)&&p.period?.number===r.period&&time!==null&&time===externalTime;
}
function auditPlayRows(rows,identity,normalized,raw){
 if(!Array.isArray(rows)||rows.length>=2000||rows.some(r=>!r||String(r.gameId)!==identity.gameId||r.season!==identity.season))throw Error('PLAY_SCOPE_OR_TRUNCATION');
 const players=new Map(),plays=playIndex(raw),labels=new Map([[name(identity.homeLabel),identity.home],[name(identity.awayLabel),identity.away]]);
 for(const r of normalized){if(r.gameId!==identity.gameId||r.completed!==true||players.has(r.playerId))throw Error('NORMALIZED_PLAYER_SCOPE_CONFLICT');players.set(r.playerId,r);}
 const counts={rows:rows.length,rareRows:0,rareExactPlayer:0,rareExactPlay:0,rareFullMatch:0,rareDuplicate:0,rareTypeCounts:{},withheld:{},distinctMatchedAthletes:new Set(),distinctMatchedPlays:new Set()};
 const seen=new Set(),reject=k=>{counts.withheld[k]=(counts.withheld[k]??0)+1;};
 for(const r of rows){
  if(typeof r.statType!=='string'||!/fumbl|intercept/i.test(r.statType))continue;
  counts.rareRows++;counts.rareTypeCounts[r.statType]=(counts.rareTypeCounts[r.statType]??0)+1;
  const team=labels.get(name(r.team)),opp=labels.get(name(r.opponent)),a=players.get(String(r.athleteId)),p=plays.get(String(r.playId));
  if(!id(r.athleteId)||!id(r.playId)||!Number.isFinite(r.stat)||!team||!opp||team===opp){reject('INVALID_ASSOCIATION');continue;}
  const k=JSON.stringify([r.athleteId,r.playId,r.statType]);if(seen.has(k)){counts.rareDuplicate++;reject('DUPLICATE_ASSOCIATION');continue;}seen.add(k);
  const player=!!a&&a.team===team&&a.opponent===opp&&!!name(a.name)&&name(a.name)===name(r.athleteName),play=playMatch(p,r);
  counts.rareExactPlayer+=Number(player);counts.rareExactPlay+=Number(play);
  if(!player){reject('PLAYER_ID_NAME_TEAM_MISMATCH');continue;}
  if(!play){reject('PLAY_ID_PERIOD_CLOCK_MISMATCH');continue;}
  counts.rareFullMatch++;counts.distinctMatchedAthletes.add(String(r.athleteId));counts.distinctMatchedPlays.add(String(r.playId));
 }
 return {...counts,distinctMatchedAthletes:counts.distinctMatchedAthletes.size,distinctMatchedPlays:counts.distinctMatchedPlays.size,sourcePlayIds:plays.size};
}
// Only known, exact rare-stat labels. Unexpected labels remain diagnostic.
const MAP={fumbles:{FUM:'Fumbles',LOST:'Fumbles Lost',REC:'Fumbles Recovered'},interceptions:{INT:'Defensive Interceptions',YDS:'Interception Yards',TD:'Interception TDs'}};
function boxAudit(external,identity,normalized){
 if(!Array.isArray(external)||external.length!==1||String(external[0]?.id)!==identity.gameId||!Array.isArray(external[0].teams)||external[0].teams.length!==2)throw Error('CFBD_BOX_SCOPE_CONFLICT');
 const labels=new Map([[name(identity.homeLabel),identity.home],[name(identity.awayLabel),identity.away]]),seenTeams=new Set(),players=new Map(normalized.map(r=>[String(r.playerId),r])),counts={rareFields:{},explicitPairs:0,matchedValues:0,conflictingValues:0,identityWithheld:0,unmappedFields:0,missingEspnValue:0,duplicateFields:0},seen=new Set();
 for(const t of external[0].teams){
  const team=labels.get(name(t.team)),want=t.homeAway==='home'?identity.home:t.homeAway==='away'?identity.away:null;
  if(!team||team!==want||seenTeams.has(team)||!Array.isArray(t.categories))throw Error('BOX_TEAM_SCOPE_CONFLICT');seenTeams.add(team);
  for(const c of t.categories){
   const family=typeof c.name==='string'?c.name.toLowerCase():'';
   if(!Object.hasOwn(MAP,family)||!Array.isArray(c.types))continue;
   for(const type of c.types){
    if(typeof type.name!=='string'||!Array.isArray(type.athletes))continue;
    const field=family+':'+type.name,stat=MAP[family][type.name];
    counts.rareFields[field]=(counts.rareFields[field]??0)+type.athletes.length;
    if(!stat){counts.unmappedFields+=type.athletes.length;continue;}
    for(const x of type.athletes){
     const a=players.get(String(x.id));if(!a||a.team!==team||!name(a.name)||name(a.name)!==name(x.name)){counts.identityWithheld++;continue;}
     const k=JSON.stringify([team,x.id,stat]);if(seen.has(k)){counts.duplicateFields++;continue;}seen.add(k);
     if(!Object.hasOwn(a.stats,stat)){counts.missingEspnValue++;continue;}
     if(!/^-?\d+$/.test(String(x.stat))||!Number.isSafeInteger(Number(x.stat))||!Number.isFinite(a.stats[stat])){counts.conflictingValues++;continue;}
     counts.explicitPairs++;if(a.stats[stat]===Number(x.stat))counts.matchedValues++;else counts.conflictingValues++;
    }
   }
  }
 }
 return counts;
}
async function getCfbd(endpoint,param,gameId,key,fetcher){
 if(!['/games','/plays/stats','/games/players'].includes(endpoint)||!id(gameId)||!key)throw Error('CFBD_REQUEST_INVALID');
 const u=new URL('https://api.collegefootballdata.com'+endpoint);u.searchParams.set(param,gameId);
 let r;try{r=await fetcher(u,{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(15000)});}catch{throw Error('CFBD_FETCH_FAILED');}
 if(!r.ok||!r.body)throw Error('CFBD_HTTP_'+r.status);
 const reader=r.body.getReader(),chunks=[];let bytes=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>4*1024*1024){await reader.cancel();throw Error('CFBD_RESPONSE_TOO_LARGE');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('CFBD_INVALID_JSON');}
}
async function run({key,fetcher=fetch,dir='.ncaaf-source-cache'}={}){
 if(typeof key!=='string'||!key.trim())throw Error('CFBD_SECRET_REQUIRED');
 const archive=loadNormalized({dir}),game=archive.games.find(g=>g.id===GAME);
 if(!game)throw Error('VERIFIED_GAME_NOT_RETAINED');
 const raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+game.id+'.json'),'utf8')),normalized=archive.rows.filter(r=>r.gameId===game.id);
 const identity=gameIdentity(game,raw,await getCfbd('/games','id',game.id,key,fetcher));
 const associations=auditPlayRows(await getCfbd('/plays/stats','gameId',game.id,key,fetcher),identity,normalized,raw);
 const box=boxAudit(await getCfbd('/games/players','id',game.id,key,fetcher),identity,normalized);
 return {contract:'ncaaf-cfbd-identity-v1',gameId:game.id,requests:3,oddsRequests:0,gameIdentityVerified:true,associations,box,sourceIndependent:false,completeParticipationVerified:false,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false};
}
if(require.main===module){if(process.env.CFBD_EXPLICIT_IDENTITY!=='true'){console.error('EXPLICIT_IDENTITY_APPROVAL_REQUIRED');process.exitCode=1;}else run({key:process.env.CFBD_API_KEY}).then(a=>console.log('NCAAF_CFBD_IDENTITY',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={playMatch,auditPlayRows,boxAudit,gameIdentity,playIndex,getCfbd,run};
