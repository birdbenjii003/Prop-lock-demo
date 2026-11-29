'use strict';
// Read-only historical evidence. Never use as a current injury status or forecast.
const injuryMetricBounds=Object.freeze({targets:100,carries:100,snaps:200,snap_share:1,observed_targets_share:1,observed_carries_share:1});
const injuryEvidenceLabels=Object.freeze({
 directionally_consistent_descriptive:'Directionally consistent historical evidence',
 stable_raw_context_insufficient:'Stable direction; limited matchup evidence',
 single_game_sensitive:'Sensitive to individual games',
 context_disagreement:'Raw and matchup-matched directions disagree',
 no_observed_difference:'No observed difference'
});
function injuryResearchLookup(payloads,playerId){
 const id=v=>typeof v==='string'&&/^[0-9]{2}-[0-9]{7}$/.test(v);
 const fail=()=>({status:'invalid_or_unavailable',rows:[],projection_enabled:false});
 if(!id(playerId)||!Array.isArray(payloads)||payloads.length===0||payloads.length>3)return fail();
 const seasons=new Set(),keys=new Set(),rows=[];
 const owns=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 for(const p of payloads){
  if(!p||p.schema_version!==1||!['2023','2024','2025'].includes(p.season)||seasons.has(p.season)||p.research_only!==true||
   ['projection_enabled','causal_claim','final_inactive_verified','pregame_timestamp_verified'].some(k=>p[k]!==false)||
   p.share_denominator!=='observed_valid_player_rows_not_verified_team_totals'||!Array.isArray(p.comparisons)||p.comparisons.length>10000)return fail();
  seasons.add(p.season);
  for(const r of p.comparisons){
   if(!r||!id(r.player_id)||!id(r.teammate_id)||r.player_id===r.teammate_id||typeof r.team!=='string'||!/^[A-Z]{2,3}$/.test(r.team)||
    !owns(injuryMetricBounds,r.metric)||!owns(injuryEvidenceLabels,r.reliability)||!['QB','RB','FB','WR','TE'].includes(r.position))return fail();
   const bound=injuryMetricBounds[r.metric],key=[p.season,r.team,r.player_id,r.teammate_id,r.metric].join('|');
   if(keys.has(key))return fail();
   keys.add(key);
   if(![r.present_n,r.absence_candidate_n].every(n=>Number.isInteger(n)&&n>=5&&n<=18)||r.present_n+r.absence_candidate_n>18||
    ![r.present_mean,r.absence_candidate_mean].every(n=>finite(n)&&n>=0&&n<=bound)||
    !finite(r.difference)||Math.abs(r.difference-(r.absence_candidate_mean-r.present_mean))>1e-8||
    !finite(r.descriptive_standard_error)||r.descriptive_standard_error<0||
    !Number.isInteger(r.matched_n)||r.matched_n<0||r.matched_n>Math.min(r.present_n,r.absence_candidate_n)||
    (r.matched_n>=5?(!finite(r.matched_difference)||Math.abs(r.matched_difference)>bound):r.matched_difference!==null))return fail();
   if(r.player_id===playerId)rows.push({
    season:p.season,team:r.team,player_id:r.player_id,teammate_id:r.teammate_id,
    metric:r.metric,position:r.position,present_n:r.present_n,absence_candidate_n:r.absence_candidate_n,
    present_mean:r.present_mean,absence_candidate_mean:r.absence_candidate_mean,difference:r.difference,
    descriptive_standard_error:r.descriptive_standard_error,matched_n:r.matched_n,matched_difference:r.matched_difference,
    reliability:r.reliability,evidence_label:injuryEvidenceLabels[r.reliability]
   });
  }
 }
 rows.sort((a,b)=>b.season.localeCompare(a.season)||a.team.localeCompare(b.team)||a.teammate_id.localeCompare(b.teammate_id)||a.metric.localeCompare(b.metric));
 return {status:rows.length?'historical_research_available':'no_eligible_comparisons',rows,covered_seasons:[...seasons].sort(),projection_enabled:false,final_inactive_verified:false,pregame_timestamp_verified:false};
}
if(typeof module!=='undefined'&&module.exports)module.exports={injuryResearchLookup};
