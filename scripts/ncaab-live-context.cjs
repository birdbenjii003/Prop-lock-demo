'use strict';
const {roster,eventSummary}=require('./ncaab-availability-probe.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const timestamp=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):null;
const day=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
function season(ms){const d=day(ms);return Number(d.slice(0,4))+(Number(d.slice(5,7))>=8?1:0);}
const label=x=>typeof x==='string'&&x.trim()&&x.length<=80?x.trim():null;
const unavailable=reason=>({status:'LIVE_CONTEXT_UNAVAILABLE',reason,authenticated:false,rosterMembership:null,injuries:null,rotation:null,pace:null,availabilityVerified:false,confirmedLineup:false,adjustment:null});
function buildSnapshot(event,rawByLabel,observedAt){
 const now=timestamp(observedAt),start=timestamp(event?.start);
 if(now===null||start===null||start<=now||!id(event.gameId)||!id(event.home)||!id(event.away)||event.home===event.away||!(rawByLabel instanceof Map))return null;
 const summary=rawByLabel.get('summary:'+event.gameId),scoreboard=rawByLabel.get('scoreboard:'+day(start));
 if(!summary||!scoreboard||!eventSummary(summary.raw,event).matched||!require('./ncaab-availability-probe.cjs').scheduled(scoreboard.raw,{date:day(start),now}).games.some(g=>g.gameId===event.gameId&&g.home===event.home&&g.away===event.away&&g.start===event.start))return null;
 const teams={};
 for(const team of [event.home,event.away]){
  const entry=rawByLabel.get('roster:'+team),raw=entry?.raw,captured=timestamp(entry?.observedAt),source=timestamp(raw?.timestamp);
  const r=roster(raw,team);
  if(r.status!=='ROSTER_IDENTITY_OBSERVED'||r.season!==season(start)||captured===null||captured>now||now-captured>3600000||source===null||source>captured||captured-source>86400000)continue;
  const players=raw.athletes.flatMap(a=>Array.isArray(a?.items)?a.items:[a]);
  teams[team]={team,sourceTimestamp:new Date(source).toISOString(),observedAt:new Date(captured).toISOString(),players:players.map(a=>({playerKey:'ncaab:espn:'+a.id,position:label(a.position?.abbreviation),providerStatus:label(a.status?.name)??label(a.status?.type)??label(a.status),injuryEntries:Array.isArray(a.injuries)?a.injuries.length:null}))};
 }
 // A shared player ID on both opponent rosters is ambiguous; withhold snapshot.
 if(teams[event.home]&&teams[event.away]&&teams[event.home].players.some(p=>teams[event.away].players.some(q=>p.playerKey===q.playerKey)))return null;
 return {source:'ESPN',observedAt:new Date(now).toISOString(),event:{...event},teams,availabilityVerified:false,confirmedLineup:false};
}
function context(snapshot,{playerKey,team,opponent,gameId,asOf,asOfTime}={}){
 const now=timestamp(asOfTime),captured=timestamp(snapshot?.observedAt),start=timestamp(snapshot?.event?.start);
 if(!snapshot||snapshot.source!=='ESPN'||now===null||captured===null||start===null||captured>now||now-captured>3600000||now>=start||day(now)!==asOf||day(start)!==asOf)return unavailable('MISSING_STALE_OR_FUTURE_CONTEXT');
 const e=snapshot.event;
 if(e.gameId!==gameId||!id(team)||!id(opponent)||!((e.home===team&&e.away===opponent)||(e.away===team&&e.home===opponent)))return unavailable('EVENT_OR_TEAM_MISMATCH');
 const r=snapshot.teams?.[team],other=snapshot.teams?.[opponent],p=r?.players?.filter(x=>x.playerKey===playerKey);
 const source=timestamp(r?.sourceTimestamp),observed=timestamp(r?.observedAt);
 if(!r||r.team!==team||p?.length!==1||other?.players?.some(x=>x.playerKey===playerKey)||source===null||observed===null||source>observed||observed>captured||now-observed>3600000||now-source>86400000)return unavailable('ROSTER_IDENTITY_OR_FRESHNESS_UNVERIFIED');
 return {...unavailable(null),status:'PREGAME_ROSTER_CONTEXT',source:'ESPN',gameId:e.gameId,team,opponent,scheduledStart:e.start,observedAt:r.observedAt,sourceTimestamp:r.sourceTimestamp,rosterMembership:true,position:p[0].position,providerStatus:p[0].providerStatus,listedInjuryEntries:p[0].injuryEntries,rosterSize:r.players.length,opponentRosterSize:other?.players?.length??null,limitations:['Roster membership and provider status are not game availability or lineup confirmation.','Missing injury entries do not mean healthy.']};
}
module.exports={buildSnapshot,context,unavailable};
