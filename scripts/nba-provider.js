'use strict';
const NBA_PROVIDER_BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/';
const NBA_PROVIDER_ALIASES={GS:'GSW',NY:'NYK',NO:'NOP',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'};
const NBA_PROVIDER_TEAMS=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
function nbaProviderTeam(v){const t=NBA_PROVIDER_ALIASES[v]||v;if(!NBA_PROVIDER_TEAMS.has(t))throw Error('Unknown team abbreviation');return t;}
function nbaProviderRoster(raw,team,fetchedAt){
 if(nbaProviderTeam(raw?.team?.abbreviation)!==team||!Array.isArray(raw.athletes)||!raw.athletes.length)throw Error('Roster identity or shape mismatch');
 const players=[],ids=new Set();
 for(const p of raw.athletes){
  if(typeof p?.id!=='string'||!/^\d+$/.test(p.id)||ids.has(p.id)||typeof p.displayName!=='string'||!p.displayName.trim())throw Error('Invalid or duplicate roster athlete');
  ids.add(p.id);const position=p.position?.abbreviation;players.push({id:p.id,name:p.displayName,team,...(['PG','SG','SF','PF','C','G','F','G-F','F-G','F-C','C-F'].includes(position)?{position}:{})});
 }
 return {provider:'ESPN',fetchedAt,players};
}
function nbaProviderSchedule(raw,team,fetchedAt){
 if(nbaProviderTeam(raw?.team?.abbreviation)!==team||!Array.isArray(raw.events))throw Error('Schedule identity or shape mismatch');
 const games=[],ids=new Set();
 for(const e of raw.events){
  if(typeof e?.id!=='string'||!/^\d+$/.test(e.id)||ids.has(e.id)||!Array.isArray(e.competitions)||e.competitions.length!==1)throw Error('Invalid schedule event');
  const c=e.competitions[0],a=c.competitors;
  if(!Array.isArray(a)||a.length!==2||a.filter(x=>x.homeAway==='home').length!==1||a.filter(x=>x.homeAway==='away').length!==1)throw Error('Invalid competition sides');
  const home=nbaProviderTeam(a.find(x=>x.homeAway==='home').team?.abbreviation),away=nbaProviderTeam(a.find(x=>x.homeAway==='away').team?.abbreviation);
  if(home===away||![home,away].includes(team)||typeof e.date!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(e.date)||!Number.isFinite(Date.parse(e.date)))throw Error('Invalid game identity or time');
  const type=c.status?.type||e.status?.type;
  const status={STATUS_SCHEDULED:'SCHEDULED',STATUS_FINAL:'FINAL',STATUS_POSTPONED:'POSTPONED',STATUS_CANCELED:'CANCELLED',STATUS_CANCELLED:'CANCELLED',STATUS_IN_PROGRESS:'IN_PROGRESS',STATUS_HALFTIME:'IN_PROGRESS',STATUS_END_PERIOD:'IN_PROGRESS'}[type?.name];
  if(!status)throw Error('Unsupported game status: '+String(type?.name));
  ids.add(e.id);games.push({id:e.id,start:new Date(e.date).toISOString(),home,away,status});
 }
 return {provider:'ESPN',team,fetchedAt,games};
}
async function nbaProviderFetch(team,kind,{fetcher=fetch,clock=()=>new Date()}={}){
 if(!NBA_PROVIDER_TEAMS.has(team)||!['roster','schedule'].includes(kind))throw Error('Unsupported provider request');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
 const response=await fetcher(NBA_PROVIDER_BASE+team.toLowerCase()+'/'+kind,{signal:controller.signal,redirect:'error',credentials:'omit',cache:'no-store'});
 if(!response.ok)throw Error('Provider HTTP '+response.status);
 const reader=response.body?.getReader();if(!reader)throw Error('Missing response body');
 const decoder=new TextDecoder();let bytes=0,text='';
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('Provider response exceeds limit');}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();}finally{reader.releaseLock();}
 const raw=JSON.parse(text),at=clock().toISOString();
 return kind==='roster'?nbaProviderRoster(raw,team,at):nbaProviderSchedule(raw,team,at);
 }finally{clearTimeout(timer);}
}
if(typeof module!=='undefined')module.exports={nbaProviderRoster,nbaProviderSchedule,nbaProviderFetch};
