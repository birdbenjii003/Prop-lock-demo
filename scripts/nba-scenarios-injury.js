'use strict';
const {nbaScenarios}=require('./nba-scenarios');
const {nbaInjuryContext}=require('./nba-injury-context');
const {nbaInjuryCandidateBridge}=require('./nba-injury-candidate-bridge');
// Diagnostic research only. Revalidate raw source inputs at point of use.
function nbaScenariosInjury(profile,line,{candidate,schedule,context,roster,fetchedAt,profiles=[],now=Date.now(),customMinutes=null}={}){
 const asOf=Number.isFinite(now)?new Date(now).toISOString().slice(0,10):null;
 const base=nbaScenarios(profile,line,{asOf,customMinutes});
 const unavailable=reason=>({...base,injury:{status:'UNAVAILABLE',reason},injuryAdjustedRange:null,projection_enabled:false});
 if(base.status==='UNAVAILABLE'||!Number.isFinite(now))return unavailable('INVALID_RESEARCH_INPUT');
 const match=nbaInjuryCandidateBridge(candidate,schedule,context,roster,{fetchedAt,now});
 if(match.status!=='CANDIDATE_MATCHED'||match.publicationEnabled!==false)return unavailable(match.reason||'CANDIDATE_UNVERIFIED');
 const injury=nbaInjuryContext(profile,context,roster,match.snapshot,profiles,{now});
 if(injury.status!=='MATCHED_REPORT_CONTEXT')return unavailable(injury.reason);
 const flags=[];
 if(injury.selectedStatus==='OUT')flags.push('SELECTED_PLAYER_OUT');
 else if(injury.availabilityConcern)flags.push('SELECTED_AVAILABILITY_UNCERTAIN');
 if(injury.rotationReview)flags.push('TEAM_ROTATION_REVIEW');
 if(injury.selectedStatus===null)flags.push('SELECTED_STATUS_NOT_LISTED');
 return {...base,injury,flags,injuryAdjustedRange:null,projection_enabled:false,
  conditionalEstimatesUsable:injury.selectedStatus!=='OUT'&&base.status==='ILLUSTRATIVE_NOT_CALIBRATED',
  limitations:[...(base.limitations||[]).filter(x=>x!=='Injury, rotation, pace and game margin context not available.'),'Injury context is candidate-only; pace and game margin remain unavailable.','No automatic transfer of teammate minutes or usage.']};
}
module.exports={nbaScenariosInjury};
