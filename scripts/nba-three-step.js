'use strict';
(function(root){
const deep=typeof module!=='undefined'?require('./nba-deep-dive').nbaDeepDive:nbaDeepDive;
const scenarios=typeof module!=='undefined'?require('./nba-scenarios-combined').nbaScenariosCombined:root.nbaScenariosCombined;
const trait=typeof module!=='undefined'?require('./nba-trait-match').nbaTraitMatch:root.nbaTraitMatch;
const extend=typeof module!=='undefined'?require('./nba-current-history').extend:root.nbaCurrentHistory.extend;
function run(profile,line,{profiles=[],opponent=null,now=Date.now(),...sources}={}){
 const disabled={projection_enabled:false,overProbability:null,underProbability:null,adjustedRange:null};
 if(!Number.isFinite(now)||Math.abs(now)>8.64e15||!Number.isFinite(line)||line<0)return {status:'UNAVAILABLE',reason:'INVALID_INPUT',...disabled};
 const asOf=new Date(now).toISOString().slice(0,10);
 const s=scenarios(profile,line,{...sources,profiles,now});
 const live=s.context?.status==='MATCHED_SOURCE_CONTEXT'?s.context.game.opponent:null;
 const target=opponent||live;
 const mismatch=Boolean(opponent&&live&&opponent!==live);
 const d=deep(profile,line,{opponent:target,asOf});
 if(d.status==='UNAVAILABLE')return {status:'UNAVAILABLE',reason:'INVALID_HISTORY',...disabled};
 const t=target?trait(profile,line,{profiles,opponent:target,asOf,multiTrait:true}):{status:'UNAVAILABLE',reason:'OPPONENT_UNAVAILABLE'};
 const recent=s.context?.status==='MATCHED_SOURCE_CONTEXT'&&Array.isArray(sources.recentHistory)?extend(profile,sources.recentHistory,s.context,{now}):null;
 const recentRows=recent?.added?recent.profile.records.filter(r=>!profile.records.some(x=>x.gameId===r.gameId)):[];
 const refs=[];
 const add=(method,label,value)=>{if(Number.isFinite(value))refs.push({method,label,value,relation:value>line?'ABOVE':value<line?'BELOW':'EQUAL'});};
 add('Deep Dive','Weighted historical reference',d.historical);
 add('Deep Dive','Minutes reference',d.minutesReference);
 if(!mismatch&&s.status!=='PLAYER_OUT'&&s.baseline?.status==='ILLUSTRATIVE_NOT_CALIBRATED'){
  for(const v of s.baseline.scenarios||[])add('Scenarios',v.label,v.estimate);
 }
 if(t.status==='DESCRIPTIVE_TRAIT_MATCH')add('Trait Match','Comparable player average',t.peerSample.average);
 const flags=[...(d.conflicts||[]),...(mismatch?[]:s.flags||[])];
 if(mismatch)flags.push('MANUAL_OPPONENT_DIFFERS_FROM_UPCOMING_GAME');
 if(t.conflict)flags.push('TRAIT_PLAYER_PEER_CONFLICT');
 if(refs.some(r=>r.relation==='ABOVE')&&refs.some(r=>r.relation==='BELOW'))flags.push('REFERENCES_ON_OPPOSITE_SIDES');
 const missing=[...(mismatch?['MATCHING_SCENARIO_CONTEXT']:s.missing||[])];
 if(d.all.games<5)missing.push('DEEP_DIVE_SAMPLE');
 if(t.status!=='DESCRIPTIVE_TRAIT_MATCH')missing.push('TRAIT_SAMPLE_OR_CONTEXT');
 if(!recentRows.length)missing.push('RECENT_HISTORY');
 const ranges=[];
 if(d.band)ranges.push({source:'Observed historical percentiles',...d.band});
 if(!mismatch&&s.status!=='PLAYER_OUT'&&s.baseline?.range)ranges.push({source:'Hypothetical minutes assumptions',...s.baseline.range});
 if(!mismatch&&s.calibration?.status==='HISTORICAL_INTERVAL_AUDIT')ranges.push({source:'Historical baseline interval',...s.calibration.range});
 return {status:!mismatch&&s.status==='PLAYER_OUT'?'REPORTED_PLAYER_OUT':flags.length?'CONFLICTING_DESCRIPTIVE_EVIDENCE':missing.length?'PARTIAL_DESCRIPTIVE_EVIDENCE':'DESCRIPTIVE_EVIDENCE',playerKey:profile.playerKey,stat:profile.stat,line,asOf,opponent:target,matchupMismatch:mismatch,deepDive:d,scenarios:s,traitMatch:t,references:refs,ranges,flags:[...new Set(flags)],missing:[...new Set(missing)],recent:{games:recentRows.length,average:recentRows.length?recentRows.reduce((n,r)=>n+r.value,0)/recentRows.length:null,coverageComplete:false},...disabled,limitations:['References share historical data and are not independent votes.','Ranges have different meanings and are never averaged into a forecast.','Recent retrieved games remain separate from historical trait windows until continuous coverage is verified.','No condition-adjusted probability or betting recommendation.']};
}
if(typeof module!=='undefined')module.exports={nbaThreeStep:run};else root.nbaThreeStep=run;
})(typeof window!=='undefined'?window:null);
