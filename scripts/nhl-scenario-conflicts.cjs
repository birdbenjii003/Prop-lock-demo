'use strict';
// Distinguish historical contrasts from conditional sensitivity; never vote or pool overlapping cases.
function scenarioConflicts(s,line){
 const valid=Number.isFinite(line)&&line>=0,refs=[],flags=[],missing=[];
 const side=v=>!valid?null:v>line?'ABOVE':v<line?'BELOW':'AT_LINE';
 function add(id,value,games,kind){
  if(!Number.isFinite(value)||!Number.isInteger(games)||games<5)return null;
  const ref={id,value,games,kind,side:side(value),dependency:'SHARED_PLAYER_HISTORY'};
  refs.push(ref);return ref;
 }
 function contrast(code,a,b){
  if(a&&b&&valid&&((a.side==='ABOVE'&&b.side==='BELOW')||(a.side==='BELOW'&&b.side==='ABOVE')))flags.push({code,references:[a.id,b.id],kind:a.kind==='HYPOTHETICAL'||b.kind==='HYPOTHETICAL'?'CONDITIONAL':'OBSERVED'});
 }
 const w=s.workloadSensitivity,e=s.environment,p=s.personnel,j=s.interactions;
 const workload=(w?.cases||[]).map(c=>{
  const h=add('workload:'+c.id,c.estimate,w.games,'HYPOTHETICAL');
  const o=add('comparable:'+c.id,c.comparableAverage,c.comparableGames,'OBSERVED');
  contrast('FIXED_RATE_VS_COMPARABLE',h,o);return h;
 }).filter(Boolean);
 for(let i=0;i<workload.length;i++)for(let k=i+1;k<workload.length;k++)contrast('WORKLOAD_SENSITIVITY',workload[i],workload[k]);
 const env=new Map((e?.splits||[]).map(c=>[c.id,add('environment:'+c.id,c.production?.mean,c.games,'OBSERVED')]));
 for(const c of e?.contrasts||[])contrast('ENVIRONMENT_CONTRAST',env.get(c.groups[0]),env.get(c.groups[1]));
 for(const t of p?.teammates||[]){
  const a=add('personnel:'+t.playerKey+':observed',t.together.average,t.together.games,'OBSERVED');
  const b=add('personnel:'+t.playerKey+':unobserved',t.unobserved.average,t.unobserved.games,'OBSERVED');
  contrast('COAPPEARANCE_CONTRAST_NOT_INJURY_EFFECT',a,b);
 }
 for(const c of j?.cases||[]){
  const id='joint:'+c.conditions.map(x=>x.axis+'='+x.value).join('|');
  contrast('JOINT_CONDITION_CONTRAST',add(id,c.sample.production?.mean,c.sample.games,'OBSERVED'),add(id+':complement',c.complement.production?.mean,c.complement.games,'OBSERVED'));
 }
 if(!workload.length)missing.push('WORKLOAD_SAMPLE');
 if(!e?.contrasts?.length)missing.push('ENVIRONMENT_COMPARISON');
 if(!p?.teammates?.some(t=>t.contrast))missing.push('PERSONNEL_COMPARISON');
 if(!j?.cases?.some(c=>c.contrast))missing.push('JOINT_COMPARISON');
 if(s.opponentEnvironment?.status!=='DESCRIPTIVE_OPPONENT_ENVIRONMENT')missing.push('OPPONENT_TEAM_SAMPLE');
 missing.push('VERIFIED_UPCOMING_CONTEXT','VERIFIED_INJURIES','INDEPENDENT_PREDICTIVE_VALIDATION');
 const observed=refs.filter(r=>r.kind==='OBSERVED'),hypothetical=refs.filter(r=>r.kind==='HYPOTHETICAL');
 const span=a=>a.length?{low:Math.min(...a.map(r=>r.value)),high:Math.max(...a.map(r=>r.value)),kind:'REFERENCE_SPAN_NOT_PREDICTION_INTERVAL'}:null;
 const mixed=observed.some(r=>r.side==='ABOVE')&&observed.some(r=>r.side==='BELOW');
 return {status:!valid?'LINE_UNAVAILABLE':mixed?'OBSERVED_DISAGREEMENT':flags.length?'CONDITIONAL_SENSITIVITY':refs.length<2?'INSUFFICIENT_EVIDENCE':'NO_DETECTED_DISAGREEMENT',refs,flags,missing,observedSpan:span(observed),hypotheticalSpan:span(hypothetical),productionEnabled:false,independentEvidence:false,probability:null,adjustment:null,limitations:['Shared observations cannot be counted as independent votes.','Different historical conditions need not apply simultaneously.','No detected disagreement does not establish confidence.','Reference spans are not calibrated predictive ranges.']};
}
module.exports={scenarioConflicts};
