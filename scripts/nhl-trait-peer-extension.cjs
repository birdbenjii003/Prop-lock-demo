'use strict';
const {matchupTime}=require('./nhl-trait-matchup-time.cjs');
const {valid}=require('./nhl-trait-peer-archive.cjs');
// This source is for opponent peers only. The selected player's history remains the
// original retained box archive; no older minutes, results, or role are appended to it.
function expandedPeerHistory(own,rows,archive,opts){
 const base={scope:'PRIOR_SEASON_OPPONENT_PEERS_ONLY',productionEnabled:false,independentEvidence:false,adjustment:null,probability:null,optionalPowerPlayTimeCompared:false};
 const empty=reason=>({...base,status:'UNAVAILABLE',reason,sample:null});
 if(archive?.status!=='VERIFIED_PEER_ARCHIVE'||!Array.isArray(archive.rows)||!archive.rows.length)return empty(archive?.reason??'NHL_PRIOR_PEER_ARCHIVE_UNAVAILABLE');
 if(!opts.opponent||!own.length)return empty('PLAYER_OR_OPPONENT_UNAVAILABLE');
 const prior=archive.rows.filter(r=>r.role===opts.role&&r.date<opts.asOf&&r.playerKey!==opts.playerKey);
 if(!prior.length)return empty('NO_PRIOR_PEER_ROWS');
 const keys=new Set(rows.map(r=>r.playerKey+':'+r.gameId)),seen=new Set();
 if(prior.some(r=>{const k=r.playerKey+':'+r.gameId;if(!valid(r)||keys.has(k)||seen.has(k))return true;seen.add(k);return false;}))return empty('PRIOR_PEER_IDENTITY_CONFLICT');
 // Match only source-common traits; the added archive lacks power-play ice time.
 // Preserve native matching separately and label this comparison in the report.
 const common=r=>({...r,powerPlaySeconds:null});
 const q=matchupTime(own.map(common),[...rows.filter(r=>r.date<opts.asOf).map(common),...prior.map(common)],opts);
 return {...base,status:q.sample?.status==='OBSERVED'?'DESCRIPTIVE_EXPANDED_PEER_MATCH':'INSUFFICIENT_EXPANDED_PEER_SAMPLE',source:archive.source,season:archive.season,attribution:archive.attribution,priorPeerRows:prior.length,sample:q.sample,diagnostics:q.diagnostics,broaderCombined:q.broader?.combinedSample??null,limitations:['Selected player history and workload are unchanged.','Optional power-play time excluded in this source-common comparison.','Shared NHL upstream; retrospective observed peers, not independent calibration.']};
}
module.exports={expandedPeerHistory};
