'use strict';
(function(root){
const core=typeof module!=='undefined'?require('./trait-feature-core'):root.traitFeatureCore;
const features=['Points','Rebounds','Assists','Three Pointers Made','Steals','Blocks','Turnovers'];
const canon=s=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
function describe(profile,profiles,{asOf,roster,now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason});
 if(profile?.sport!=='NBA'||profile.source!=='historical'||!/^nba:\d+$/.test(profile.playerKey)||!Array.isArray(profiles)||typeof asOf!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf)))return fail('INVALID_PROFILE');
 const series=profiles.filter(p=>p.playerKey===profile.playerKey&&p.sport==='NBA'&&p.source==='historical'&&canon(p.name)===canon(profile.name));
 const observed=core.windowFeatures(series,features,{before:asOf,scale:36});
 if(observed.status!=='OBSERVED_FEATURES')return observed;
 const r=observed.rates,labels=[];
 if(r.Points>=20)labels.push('HIGH_SCORING_RATE');
 if(r.Assists>=6)labels.push('HIGH_ASSIST_RATE');
 if(r.Rebounds>=9)labels.push('HIGH_REBOUND_RATE');
 if(r['Three Pointers Made']>=2.5)labels.push('HIGH_THREE_POINT_MAKE_RATE');
 if(r.Blocks>=1.5)labels.push('HIGH_BLOCK_RATE');
 if(r.Steals>=1.5)labels.push('HIGH_STEAL_RATE');
 const workload=observed.averageMinutes>=30?'HIGH_MINUTES':observed.averageMinutes>=20?'MID_MINUTES':'LOW_MINUTES';
 let position=null;const at=Date.parse(roster?.fetchedAt);
 if(roster?.provider==='ESPN'&&Number.isFinite(at)&&at<=now&&now-at<=3600000&&Array.isArray(roster.players)){
  const matches=roster.players.filter(p=>p.id===profile.playerKey.slice(4));
  if(matches.length===1&&canon(matches[0].name)===canon(profile.name)&&['PG','SG','SF','PF','C','G','F','G-F','F-G','F-C','C-F'].includes(matches[0].position))position={label:matches[0].position,team:matches[0].team,fetchedAt:roster.fetchedAt,scope:'CURRENT_ROSTER_ONLY'};
 }
 return {...observed,status:'DESCRIPTIVE_PLAYER_TRAITS',workload,labels,position,thresholds:'HEURISTIC_NOT_LEAGUE_CALIBRATED',projection_enabled:false,limitations:['Per-36 production describes observed output, not shot selection, usage percentage, defensive assignments or verified play types.','Current roster position is not historical position evidence.','Thresholds are illustrative and require separate calibration.']};
}
const api={describe,features};
if(typeof module!=='undefined')module.exports=api;else root.nbaTraitCharacteristics=api;
})(typeof window!=='undefined'?window:null);
