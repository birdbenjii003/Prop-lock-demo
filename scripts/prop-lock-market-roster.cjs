'use strict';
// NBA history uses ESPN athlete IDs. Corroborate IDs and names on both team rosters;
// roster membership is not injury clearance or confirmed game participation.
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const ROOT='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/';
const id=x=>typeof x==='string'&&/^\d{1,10}$/.test(x);
const name=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=160&&!/[\x00-\x1f\x7f]/.test(x)?x.toLowerCase():null;
const fail=reason=>({status:'UNAVAILABLE',reason,currentRosterVerified:false,upcomingAvailabilityVerified:false});
function parseRoster(payload,teamId,teamName){
 if(payload?.team?.id!==teamId||name(payload.team.displayName)!==name(teamName)||!Array.isArray(payload.athletes)||payload.athletes.length<1||payload.athletes.length>40)return fail('ROSTER_TEAM_OR_SCHEMA_CONFLICT');
 const ids=new Set(),players=[];
 for(const a of payload.athletes){if(!id(a?.id)||!name(a.fullName??a.displayName)||ids.has(a.id))return fail('INVALID_ROSTER_ATHLETE');ids.add(a.id);players.push({id:a.id,name:name(a.fullName??a.displayName)});}
 return {status:'ROSTER_READ',players};
}
function reviewRosters(snapshot,home,away){
 if(home.status!=='ROSTER_READ'||away.status!=='ROSTER_READ')return {...snapshot,rosterReview:fail('BOTH_GAME_ROSTERS_REQUIRED')};
 const all=[...home.players.map(p=>({...p,side:'home'})),...away.players.map(p=>({...p,side:'away'}))];
 if(new Set(all.map(p=>p.id)).size!==all.length)return {...snapshot,rosterReview:fail('CROSS_TEAM_ROSTER_ID_CONFLICT')};
 const markets=snapshot.markets.map(m=>{
  const h=m.historicalIdentity,key=/^nba:(\d{1,10})$/.exec(h?.playerKey??'')?.[1],selected=m.providerTeamId===m.providerHomeId?'home':m.providerTeamId===m.providerAwayId?'away':null;
  let reason=null;
  if(h?.status!=='HISTORICAL_CANDIDATE_ONLY'||!key||!selected)reason='HISTORICAL_IDENTITY_REQUIRED';
  else {const matches=all.filter(p=>p.id===key),names=all.filter(p=>p.name===name(m.playerName));if(matches.length!==1)reason='PLAYER_ID_NOT_ON_GAME_ROSTERS';else if(matches[0].side!==selected)reason='PLAYER_ON_OPPOSITE_ROSTER';else if(matches[0].name!==name(m.playerName)||names.length!==1)reason='ROSTER_NAME_CONFLICT_OR_AMBIGUOUS';}
  return {...m,rosterEvidence:reason?fail(reason):{status:'ROSTER_ID_AND_NAME_CORROBORATED',reason:null,source:'ESPN',currentRosterVerified:false,upcomingAvailabilityVerified:false},upcomingMatchupVerified:false};
 });
 const corroborated=markets.filter(m=>m.rosterEvidence.status==='ROSTER_ID_AND_NAME_CORROBORATED').length;
 return {...snapshot,markets,rosterReview:{status:'ROSTER_COMPARISON_COMPLETE',reviewed:markets.length,corroborated,withheld:markets.length-corroborated,currentRosterVerified:false,upcomingAvailabilityVerified:false}};
}
function createRosterSource({env=process.env,fetcher=globalThis.fetch,clock=Date.now}={}){
 const cache=new Map();let busy=false,lastAttempt=-Infinity;
 async function check(snapshot){
  if(env.PROP_LOCK_ROSTER_ENABLED!=='true'||snapshot?.markets?.[0]?.sport!=='NBA')return snapshot;
  const s=snapshot.scheduleReview,m=snapshot.markets[0],now=clock(),fetched=timestamp(s?.fetchedAt),start=timestamp(s?.startsAt);
  if(s?.status!=='INDEPENDENT_SCHEDULE_MATCH'||s.source!=='ESPN'||s.sport!=='NBA'||fetched===null||fetched>now||now-fetched>=600000||start===null||start<=now||start!==timestamp(m.startsAt)||!id(s.espnHomeId)||!id(s.espnAwayId)||s.espnHomeId===s.espnAwayId)return {...snapshot,rosterReview:fail('FRESH_MATCHED_SCHEDULE_REQUIRED')};
  const wanted=[[s.espnHomeId,m.providerHomeName],[s.espnAwayId,m.providerAwayName]];
  const entries=wanted.map(([team,n])=>{const c=cache.get(team);return c&&c.name===n&&now>=c.at&&now-c.at<600000?c.roster:null;});
  const reviewed=requests=>({...reviewRosters(snapshot,...entries),rosterRequests:requests,rosterFetchedAt:new Date(Math.min(...wanted.map(([team])=>cache.get(team).at))).toISOString()});
  if(entries.every(Boolean))return reviewed(0);
  if(busy||now-lastAttempt<60000)return {...snapshot,rosterReview:fail('ROSTER_LOCAL_COOLDOWN')};busy=true;lastAttempt=now;let requests=0;
  try{
   for(let i=0;i<2;i++){
    if(entries[i])continue;const [team,n]=wanted[i];requests++;
    const r=await fetcher(ROOT+team+'/roster',{headers:{Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!r.ok||!r.body)return {...snapshot,rosterReview:fail('ROSTER_REQUEST_FAILED'),rosterRequests:requests};
    const reader=r.body.getReader();let size=0,chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1024*1024){await reader.cancel();return {...snapshot,rosterReview:fail('ROSTER_RESPONSE_LIMIT'),rosterRequests:requests};}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
    const roster=parseRoster(JSON.parse(Buffer.concat(chunks).toString('utf8')),team,n);if(roster.status!=='ROSTER_READ')return {...snapshot,rosterReview:roster,rosterRequests:requests};
    entries[i]=roster;cache.set(team,{name:n,at:clock(),roster});if(cache.size>30)cache.delete(cache.keys().next().value);
   }
   if(clock()>=start||clock()-fetched>=600000)return {...snapshot,rosterReview:fail('SCHEDULE_EXPIRED_DURING_ROSTER_CHECK'),rosterRequests:requests};
   return reviewed(requests);
  }catch{return {...snapshot,rosterReview:fail('ROSTER_REQUEST_FAILED'),rosterRequests:requests};}finally{busy=false;}
 }
 return {check};
}
module.exports={createRosterSource,parseRoster,reviewRosters};
