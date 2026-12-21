'use strict';
// Historical candidate review only. Provider IDs are not canonical historical IDs.
const {SPORTS}=require('./research-evidence-gateway.cjs');
const word=(v,n=160)=>typeof v==='string'&&v.length>0&&v.length<=n&&v.trim()===v&&!/[\x00-\x1f\x7f]/.test(v);
function reviewProviderSnapshot(session,snapshot,{crosswalk=null,now=Date.now()}={}){
 if(snapshot?.status!=='PROVIDER_SNAPSHOT_UNVERIFIED'||!Array.isArray(snapshot.markets)||snapshot.markets.length>20)return snapshot;
 const searches=new Map();
 const markets=snapshot.markets.map(m=>{
  const base={status:'WITHHELD',reason:null,playerKey:null,latestObservedTeam:null,canonicalStat:null,playerIdentityVerified:false,teamIdentityVerified:false,opponentIdentityVerified:false,currentRosterVerified:false};
  const result=(reason,extra={})=>({...m,identityMappingVerified:false,marketLineVerified:false,upcomingMatchupVerified:false,projection_enabled:false,calibrationVerified:false,historicalIdentity:{...base,reason,...extra}});
  if(!m||!SPORTS.includes(m.sport)||!word(m.playerName,100)||!word(m.providerPlayerId)||!word(m.providerTeamId)||!word(m.providerOpponentId)||m.providerTeamId===m.providerOpponentId||!word(m.stat,100)||!Number.isFinite(m.line))return result('INVALID_PROVIDER_IDENTITY');
  const key=JSON.stringify([m.sport,m.playerName.toLowerCase()]);
  if(!searches.has(key)){
   try{searches.set(key,session.search({sport:m.sport,query:m.playerName,limit:100}));}catch{searches.set(key,null);}
  }
  const q=searches.get(key);
  if(q?.status!=='HISTORICAL_PLAYER_SEARCH'||!Array.isArray(q.players))return result('HISTORICAL_SOURCE_UNAVAILABLE');
  if(q.totalMatches!==q.players.length)return result('INCOMPLETE_PLAYER_SEARCH');
  const matches=q.players.filter(p=>p.sport===m.sport&&word(p.name,100)&&p.name.toLowerCase()===m.playerName.toLowerCase());
  if(matches.length!==1)return result(matches.length?'AMBIGUOUS_PLAYER_IDENTITY':'EXACT_PLAYER_NOT_FOUND');
  const p=matches[0];if(!word(p.playerKey))return result('INVALID_HISTORICAL_KEY');
  const options=Array.isArray(p.statOptions)?p.statOptions.filter(o=>o.role===(m.role??null)&&o.stat===m.stat):[];
  if(options.length!==1)return result('UNSUPPORTED_OR_AMBIGUOUS_STAT');
  // Do not guess a crosswalk from names, team abbreviations or numeric substrings.
  const candidate={status:'HISTORICAL_CANDIDATE_ONLY',playerKey:p.playerKey,latestObservedTeam:p.latestObservedTeam??null,canonicalStat:options[0].stat};
  if(!crosswalk||crosswalk.status==='CROSSWALK_NOT_CONFIGURED')return result('AUTHORITATIVE_CROSSWALK_REQUIRED',candidate);
  if(crosswalk.status!=='OPERATOR_MAPPING_LOADED')return result(crosswalk.status);
  const at=new Date(now).toISOString().slice(0,10);
  const player=crosswalk.resolve(m.sport,'player',m.providerPlayerId,at),team=crosswalk.resolve(m.sport,'team',m.providerTeamId,at),opponent=crosswalk.resolve(m.sport,'team',m.providerOpponentId,at);
  if([player,team,opponent].some(x=>x.status==='MAPPING_OUTSIDE_REVIEW_WINDOW'))return result('CROSSWALK_REVIEW_EXPIRED_OR_FUTURE');
  if(player.status==='MAPPING_FOUND'&&player.canonicalId!==p.playerKey)return result('PLAYER_CROSSWALK_CONFLICT');
  if(team.status==='MAPPING_FOUND'&&p.latestObservedTeam&&team.canonicalId!==p.latestObservedTeam)return result('HISTORICAL_TEAM_CROSSWALK_CONFLICT');
  if([player,team,opponent].some(x=>x.status!=='MAPPING_FOUND'))return result('AUTHORITATIVE_CROSSWALK_REQUIRED',candidate);
  if(!p.latestObservedTeam||team.canonicalId===opponent.canonicalId)return result('HISTORICAL_TEAM_OR_OPPONENT_CONFLICT');
  // A consistent supplied mapping does not independently verify current roster,
  // upcoming fixture, or line authenticity. Do not populate an opponent for research.
  return result('OPERATOR_CROSSWALK_CONSISTENT_UNVERIFIED',{...candidate,crosswalkStatus:'CONSISTENT',mappedTeam:team.canonicalId,mappedOpponent:opponent.canonicalId});
 });
 const counts={reviewed:markets.length,historicalCandidates:markets.filter(m=>m.historicalIdentity.status==='HISTORICAL_CANDIDATE_ONLY').length,verified:0};
 return {...snapshot,markets,identityReview:{...counts,withheld:counts.reviewed-counts.historicalCandidates,uniqueHistoricalSearches:searches.size},identityMappingVerified:false,marketLineVerified:false,upcomingMatchupVerified:false,projection_enabled:false,calibrationVerified:false};
}
module.exports={reviewProviderSnapshot};
