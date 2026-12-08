'use strict';
const nbaContextEl=id=>document.getElementById(id);
const nbaContextCache=new Map(),nbaContextPending=new Map();
const nbaInjuryReader=nbaInjuryDelivery();
const nbaEspnReader=window.nbaEspnInjury.reader();
let nbaEspnExpiry=null;
const nbaBoxReader=window.nbaBoxscoreReader({storage:(()=>{try{return window.localStorage;}catch(e){return null;}})()});
let nbaScenarioSources=null,nbaInjuryExpiry=null;
function nbaScenarioSetSources(value){nbaScenarioSources=value;document.dispatchEvent(new Event('nba-scenario-context'));}
let nbaContextToken=0,nbaContextTimer=null,nbaContextExpiry=null,nbaContextProfile=null,nbaContextKey='';
async function nbaContextRequest(team,kind){
 const key=team+':'+kind,now=Date.now(),old=nbaContextCache.get(key);
 if(old&&old.until>now){if(old.error)throw Error('Provider temporarily unavailable');return old.value;}
 if(nbaContextPending.has(key))return nbaContextPending.get(key);
 if(nbaContextPending.size>=2)throw Error('Provider busy; refresh later');
 const promise=(async()=>{
  try{const value=await nbaProviderFetch(team,kind);nbaContextCache.set(key,{value,until:Date.now()+15*60000});return value;}
  catch(e){nbaContextCache.set(key,{error:true,until:Date.now()+60000});throw e;}
  finally{nbaContextPending.delete(key);}
 })();
 nbaContextPending.set(key,promise);return promise;
}
function nbaContextShow(message){nbaContextEl('nbaContextStatus').textContent=message;}
function nbaContextSelect(profile,{force=false}={}){
 const key=profile?[profile.playerKey,profile.name,profile.team].join('|'):'';
 if(!force&&key===nbaContextKey)return;
 const changed=key!==nbaContextKey;
 nbaContextProfile=profile||null;nbaContextKey=key;
 if(changed)nbaContextEl('nbaContextTeam').value='';
 const token=++nbaContextToken;
 clearTimeout(nbaContextTimer);clearTimeout(nbaContextExpiry);clearTimeout(nbaInjuryExpiry);clearTimeout(nbaEspnExpiry);
 nbaScenarioSetSources(null);
 nbaContextEl('nbaBoxStatus').textContent='';
 nbaContextEl('nbaContextPanel').hidden=!profile;
 if(!profile){nbaContextShow('No player selected.');return;}
 if(!nbaContextEl('nbaContextEnabled').checked){nbaContextShow('Optional provider requests disabled. Historical research remains available.');return;}
 const team=nbaContextEl('nbaContextTeam').value||profile.team;
 nbaContextShow('Checking current roster for '+profile.name+'…');
 nbaContextTimer=setTimeout(async()=>{
  try{
   const roster=await nbaContextRequest(team,'roster');
   if(token!==nbaContextToken)return;
   const gate=nbaGameContext(profile,roster,null);
   if(gate.reason!=='SCHEDULE_UNAVAILABLE_OR_STALE'){
    nbaContextShow('Current identity unavailable: '+gate.reason+'. If the player changed teams, select a current-team candidate.');return;
   }
   const schedule=await nbaContextRequest(team,'schedule');
   if(token!==nbaContextToken)return;
   const r=nbaGameContext(profile,roster,schedule);
   if(r.status!=='MATCHED_SOURCE_CONTEXT'){nbaContextShow('Upcoming game unavailable: '+r.reason+'.');return;}
   nbaContextShow('ESPN source match: '+profile.name+' · '+r.team+' vs '+r.game.opponent+' · '+r.game.venue+' · '+r.game.start+' UTC. Roster retrieved '+r.rosterFetchedAt+'; schedule retrieved '+r.scheduleFetchedAt+'. Player availability not confirmed.');
   nbaScenarioSetSources({roster,schedule});
   const expiry=Math.min(Date.parse(r.rosterFetchedAt)+900000,Date.parse(r.scheduleFetchedAt)+900000,Date.parse(r.game.start));
   nbaContextExpiry=setTimeout(()=>{if(token===nbaContextToken){nbaScenarioSetSources(null);nbaContextShow('Context expired. Refresh game context to check again.');}},Math.max(0,expiry-Date.now()));
   let opponentSchedule=null;
   try{opponentSchedule=await nbaContextRequest(r.game.opponent,'schedule');if(token===nbaContextToken&&nbaScenarioSources?.schedule===schedule&&Date.now()<expiry)nbaScenarioSetSources({roster,schedule,opponentSchedule});}catch(e){/* Partial context retained. */}
   const boxActive=()=>token===nbaContextToken&&nbaScenarioSources?.schedule===schedule&&Date.now()<expiry&&nbaContextEl('nbaBoxEnabled').checked;
   // Run independently of injury availability; merge results into current context.
   if(boxActive()){
    nbaContextEl('nbaBoxStatus').textContent='Collecting recent completed games…';
    (async()=>{
     try{
      const primary=await nbaBoxReader.collect(schedule,{active:boxActive});
      if(!boxActive())return;
      const other=opponentSchedule?await nbaBoxReader.collect(opponentSchedule,{active:boxActive}):null;
      if(!boxActive())return;
      const expanded=await nbaBoxReader.collect(schedule,{active:boxActive,backfill:true});
      if(!boxActive())return;
      nbaScenarioSetSources({...nbaScenarioSources,teamPace:primary.pace,opponentPace:other?.pace,participation:expanded.participation||primary.participation,recentHistory:expanded.history||primary.history,historyCoverage:expanded.coverage});
      nbaContextEl('nbaBoxStatus').textContent='Box scores: team '+(primary.pace?.games.length??0)+'/'+(primary.requestedGames??0)+'; opponent '+(other?.pace?.games.length??0)+'/'+(other?.requestedGames??0)+' pace records; '+nbaBoxReader.requestCount()+'/20 requests used this session. Observed team schedule coverage: '+(expanded.coverage?.normalizedGames??0)+'/'+(expanded.coverage?.observedFinals??0)+'; schedule completeness unverified.';
     }catch(e){if(boxActive())nbaContextEl('nbaBoxStatus').textContent='Box-score evidence unavailable.';}
    })();
   }
   const espnActive=()=>token===nbaContextToken&&nbaScenarioSources?.schedule===schedule&&Date.now()<expiry&&nbaContextEl('nbaEspnInjuryEnabled').checked;
   if(espnActive()){
    (async()=>{
     try{
      const payload=await nbaEspnReader.load();
      if(!espnActive()||!payload)return;
      let other=null;
      try{other=await nbaContextRequest(r.game.opponent,'roster');}catch(e){/* Unavailable opponent listing. */}
      if(!espnActive())return;
      const opts={fetchedAt:payload.fetchedAt,now:Date.now()};
      const teamListing=window.nbaEspnInjury.listing(payload.raw,roster,r.team,opts);
      const opponentListing=window.nbaEspnInjury.listing(payload.raw,other,r.game.opponent,opts);
      nbaScenarioSetSources({...nbaScenarioSources,espnGeneral:{team:teamListing,opponent:opponentListing}});
      const until=Math.min(expiry,...[teamListing,opponentListing].filter(x=>Number.isFinite(x.expiresAt)).map(x=>x.expiresAt));
      nbaEspnExpiry=setTimeout(()=>{if(espnActive()){const {espnGeneral,...rest}=nbaScenarioSources;nbaScenarioSetSources(rest);}},Math.max(0,until-Date.now()));
     }catch(e){/* Keep official and historical evidence independent. */}
    })();
   }
   const active=()=>token===nbaContextToken&&nbaScenarioSources?.schedule===schedule&&Date.now()<expiry&&nbaContextEl('nbaInjuryEnabled').checked;
   if(!active())return;
   const payload=await nbaInjuryReader.load();
   if(!active()||!payload)return;
   let opponentRoster=null;
   if(opponentSchedule){try{opponentRoster=await nbaContextRequest(r.game.opponent,'roster');}catch(e){/* Opponent injuries unavailable. */}}
   if(!active())return;
   // The combined engine revalidates source timestamp and exact roster/game identity.
   const sourceExpiry=Date.parse(payload.fetchedAt)+3600000;
   const reportName=payload.candidate.audit.filename;
   const fmt=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:true});
   const now=Date.now(),matches=[];
   for(let t=Math.floor((now-3600000)/60000)*60000;t<=now;t+=60000){const p=Object.fromEntries(fmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));if(reportName==='Injury-Report_'+p.year+'-'+p.month+'-'+p.day+'_'+p.hour+'_'+p.minute+p.dayPeriod+'.pdf'&&t<=Date.parse(payload.fetchedAt)&&now-t<3600000)matches.push(t);}
   if(matches.length!==1)return;
   const injuryExpiry=Math.min(sourceExpiry,matches[0]+3600000,expiry);
   if(injuryExpiry<=Date.now())return;
   nbaScenarioSetSources({...nbaScenarioSources,opponentRoster,candidate:payload.candidate,fetchedAt:payload.fetchedAt});
   nbaInjuryExpiry=setTimeout(()=>{if(active()){const {candidate,fetchedAt,opponentRoster,...rest}=nbaScenarioSources;nbaScenarioSetSources(rest);}},Math.max(0,injuryExpiry-Date.now()));
  }catch(e){if(token===nbaContextToken)nbaContextShow('Provider unavailable. Historical research is unchanged. Refresh later.');}
 },350);
}
for(const team of [...NBA_CONTEXT_TEAMS].sort()){
 const option=document.createElement('option');option.value=team;option.textContent=team;nbaContextEl('nbaContextTeam').append(option);
}
nbaContextEl('nbaEspnInjuryEnabled').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaBoxEnabled').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaInjuryEnabled').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaContextEnabled').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaContextTeam').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaContextRefresh').onclick=()=>nbaContextSelect(nbaContextProfile,{force:true});

nbaContextEl('nbaBoxForget').onclick=()=>{nbaContextEl('nbaBoxEnabled').checked=false;nbaContextSelect(nbaContextProfile,{force:true});try{const storage=window.localStorage;for(let i=storage.length-1;i>=0;i--){const k=storage.key(i);if(k?.startsWith('prop-lock-nba-final-v1:'))storage.removeItem(k);}}catch(e){}nbaContextEl('nbaBoxStatus').textContent='Local saved box-score removal attempted. Reload to clear in-memory game cache.';};
