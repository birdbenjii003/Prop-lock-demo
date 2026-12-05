'use strict';
const {nbaScenarios}=require('./nba-scenarios');
const {nbaGameContext}=require('./nba-game-context');
const {nbaInjuryContext}=require('./nba-injury-context');
const {nbaInjuryCandidateBridge}=require('./nba-injury-candidate-bridge');
// Diagnostic research only. Revalidate raw source inputs at point of use.
function nbaScenariosInjury(profile,line,{candidate,schedule,context,roster,fetchedAt,profiles=[],opponentRoster=null,opponentSchedule=null,now=Date.now(),customMinutes=null}={}){
 const asOf=Number.isFinite(now)?new Date(now).toISOString().slice(0,10):null;
 const base=nbaScenarios(profile,line,{asOf,customMinutes});
 const unavailable=reason=>({...base,injury:{status:'UNAVAILABLE',reason},opponentInjury:{status:'UNAVAILABLE',reason:'PRIMARY_CONTEXT_UNVERIFIED'},injuryAdjustedRange:null,projection_enabled:false});
 if(base.status==='UNAVAILABLE'||!Number.isFinite(now))return unavailable('INVALID_RESEARCH_INPUT');
 const match=nbaInjuryCandidateBridge(candidate,schedule,context,roster,{fetchedAt,now});
 if(match.status!=='CANDIDATE_MATCHED'||match.publicationEnabled!==false)return unavailable(match.reason||'CANDIDATE_UNVERIFIED');
 const injury=nbaInjuryContext(profile,context,roster,match.snapshot,profiles,{now});
 if(injury.status!=='MATCHED_REPORT_CONTEXT')return unavailable(injury.reason);
 const opponentUnavailable=reason=>({status:'UNAVAILABLE',reason,players:[],matchupReview:false,automaticAdjustment:null});
 let opponentInjury=opponentUnavailable('OPPONENT_SOURCE_MISSING');
 if(opponentRoster&&opponentSchedule){
  const p=opponentRoster.players?.[0];
  if(p){
   const proxy={sport:'NBA',source:'historical',playerKey:'nba:'+p.id,name:p.name,team:p.team};
   const other=nbaGameContext(proxy,opponentRoster,opponentSchedule,{now});
   if(other.status!=='MATCHED_SOURCE_CONTEXT'||other.team!==context.game.opponent||other.game.id!==context.game.id||other.game.start!==context.game.start||other.game.opponent!==context.team||other.game.venue===(context.game.venue)){
    opponentInjury=opponentUnavailable('OPPONENT_GAME_UNVERIFIED');
   }else{
    const matched=nbaInjuryCandidateBridge(candidate,opponentSchedule,other,opponentRoster,{fetchedAt,now});
    if(matched.status!=='CANDIDATE_MATCHED'||matched.publicationEnabled!==false)opponentInjury=opponentUnavailable(matched.reason||'OPPONENT_REPORT_UNVERIFIED');
    else{
     const evidence=nbaInjuryContext(proxy,other,opponentRoster,matched.snapshot,profiles,{now});
     if(evidence.status!=='MATCHED_REPORT_CONTEXT')opponentInjury=opponentUnavailable(evidence.reason);
     else{
      // Include the roster anchor itself; it is not the selected research player.
      const workloadById=new Map(evidence.teammates.map(e=>[e.playerId,e.historicalWorkload]));
      const players=matched.snapshot.entries.map(e=>({...e,historicalWorkload:workloadById.get(e.playerId)??null}));
      opponentInjury={status:'MATCHED_REPORT_CONTEXT',team:other.team,gameId:other.game.id,reportedAt:matched.snapshot.reportedAt,players,matchupReview:players.some(e=>['OUT','DOUBTFUL','QUESTIONABLE'].includes(e.status)),automaticAdjustment:null};
     }
    }
   }
  }else opponentInjury=opponentUnavailable('OPPONENT_ROSTER_UNVERIFIED');
 }
 const flags=[];
 if(injury.selectedStatus==='OUT')flags.push('SELECTED_PLAYER_OUT');
 else if(injury.availabilityConcern)flags.push('SELECTED_AVAILABILITY_UNCERTAIN');
 if(injury.rotationReview)flags.push('TEAM_ROTATION_REVIEW');
 if(injury.selectedStatus===null)flags.push('SELECTED_STATUS_NOT_LISTED');
 if(opponentInjury.matchupReview)flags.push('OPPONENT_ROTATION_REVIEW');
 return {...base,injury,opponentInjury,flags,injuryAdjustedRange:null,projection_enabled:false,
  conditionalEstimatesUsable:injury.selectedStatus!=='OUT'&&base.status==='ILLUSTRATIVE_NOT_CALIBRATED',
  limitations:[...(base.limitations||[]).filter(x=>x!=='Injury, rotation, pace and game margin context not available.'),'Injury context is candidate-only; pace and game margin remain unavailable.','No automatic transfer of teammate minutes or usage.','Opponent absences are review signals, not evidence of a numerical or directional effect.']};
}
module.exports={nbaScenariosInjury};
