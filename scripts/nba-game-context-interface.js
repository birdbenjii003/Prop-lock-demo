'use strict';
const nbaContextEl=id=>document.getElementById(id);
const nbaContextCache=new Map(),nbaContextPending=new Map();
let nbaScenarioSources=null;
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
 clearTimeout(nbaContextTimer);clearTimeout(nbaContextExpiry);
 nbaScenarioSetSources(null);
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
   try{const opponentSchedule=await nbaContextRequest(r.game.opponent,'schedule');if(token===nbaContextToken&&nbaScenarioSources?.schedule===schedule&&Date.now()<expiry)nbaScenarioSetSources({roster,schedule,opponentSchedule});}catch(e){/* Partial context is retained; opponent evidence stays unavailable. */}
  }catch(e){if(token===nbaContextToken)nbaContextShow('Provider unavailable. Historical research is unchanged. Refresh later.');}
 },350);
}
for(const team of [...NBA_CONTEXT_TEAMS].sort()){
 const option=document.createElement('option');option.value=team;option.textContent=team;nbaContextEl('nbaContextTeam').append(option);
}
nbaContextEl('nbaContextEnabled').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaContextTeam').onchange=()=>nbaContextSelect(nbaContextProfile,{force:true});
nbaContextEl('nbaContextRefresh').onclick=()=>nbaContextSelect(nbaContextProfile,{force:true});
