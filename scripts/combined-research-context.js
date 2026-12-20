'use strict';
// Shared descriptive research contract. No new estimator or probability.
function combinedOpponent(p,profiles,manual,context,now=Date.now()){
 const teams=[...new Set(profiles.filter(x=>x.stat===p.stat&&x.position===(p.position||'Unknown')).flatMap(x=>x.records?.map(r=>r.opp)||[]).filter(x=>x&&x!=='Opponent unavailable'))].sort();
 const choice=traitOpponentChoice(p,teams,manual,context,now);
 if(choice.team&&!teams.includes(choice.team))teams.push(choice.team);
 return {...choice,teams};
}
function combinedResearchContext(p,profiles,line,manual,context,weather=null,now=Date.now()){
 const base={status:'UNAVAILABLE',projection_enabled:false,overProbability:null,underProbability:null};
 if(p?.source!=='imported'||p.sport!=='NFL'||!Array.isArray(p.records)||!Number.isFinite(line)||!scenarioGsisId(p))return base;
 const choice=combinedOpponent(p,profiles,manual,context,now);
 const deep=deepDiveAlternatives(p,profiles,line);
 const scenarios=scenarioStudy(p,profiles,line,weather);
 const trait=traitMatchEvidence(p,profiles,choice.team,line);
 return {...base,status:'DESCRIPTIVE_RESEARCH',playerKey:p.playerKey,stat:p.stat,line,choice,deep,scenarios,trait,contextAligned:!!(choice.upcoming&&choice.team===choice.upcoming),gameContext:choice.upcoming?context:null};
}
// Keep historical references and conditional assumptions separate. No vote counting.
function combinedResearchReport(r){
 const out={status:'UNAVAILABLE',historical:[],conditional:[],gaps:[],conflicts:[],observedBand:null,conditionalRange:null,projection_enabled:false};
 if(r?.status!=='DESCRIPTIVE_RESEARCH'||!Number.isFinite(r.line))return out;
 const d=r.deep,s=r.scenarios,t=r.trait,line=r.line;
 const add=(rows,method,label,value)=>{if(Number.isFinite(value))rows.push({method,label,value,relation:value>line?'ABOVE':value<line?'BELOW':'EQUAL'});};
 if(d.games>=5){
  add(out.historical,'Deep Dive','Weighted historical reference',d.historical);
  add(out.historical,'Deep Dive','Opportunity reference',d.opportunity);
 }else out.gaps.push('Deep Dive: fewer than five recorded games.');
 if(d.band&&Number.isFinite(d.band.low)&&Number.isFinite(d.band.high))out.observedBand={low:d.band.low,high:d.band.high};
 else out.gaps.push('Observed historical range unavailable.');
 for(const c of d.conflicts||[])out.conflicts.push('Deep Dive: '+c.title);
 if(s.status==='ILLUSTRATIVE_NOT_CALIBRATED')for(const x of s.scenarios||[])add(out.conditional,'Scenarios',x.label,x.estimate);
 if(out.conditional.length)out.conditionalRange={low:Math.min(...out.conditional.map(x=>x.value)),high:Math.max(...out.conditional.map(x=>x.value))};
 else out.gaps.push('Scenarios: insufficient matched opportunities.');
 if(t.status==='DESCRIPTIVE_MATCHUP'){
  if(r.contextAligned){
   add(out.historical,'Trait Match','Comparable-player opponent allowance',t.opponent?.average);
   if(t.headToHead?.n>=3)add(out.historical,'Trait Match','Personal head-to-head',t.headToHead.average);
   else out.gaps.push('Personal head-to-head sample below three games.');
   if(t.conflict)out.conflicts.push('Trait Match: player and opponent averages straddle the line.');
  }else out.gaps.push('Trait Match comparison is not established as the upcoming matchup; excluded from combined historical direction.');
 }else out.gaps.push('Trait Match: insufficient comparable-defense evidence.');
 if(!r.gameContext)out.gaps.push('Upcoming game context unavailable or unverified.');
 const straddles=rows=>rows.some(x=>x.relation==='ABOVE')&&rows.some(x=>x.relation==='BELOW');
 if(straddles(out.historical))out.conflicts.push('Historical references fall on opposite sides of the line.');
 if(straddles(out.conditional))out.conflicts.push('Conditional assumptions fall on opposite sides of the line.');
 if(out.historical.some(x=>x.relation==='ABOVE')&&out.conditional.some(x=>x.relation==='BELOW')||out.historical.some(x=>x.relation==='BELOW')&&out.conditional.some(x=>x.relation==='ABOVE'))out.conflicts.push('Some conditional assumptions differ in direction from historical references.');
 out.status=!out.historical.length?'INSUFFICIENT_HISTORICAL_EVIDENCE':out.conflicts.length?'MIXED_OR_CONFLICTING_EVIDENCE':out.gaps.length?'PARTIAL_DESCRIPTIVE_EVIDENCE':'DESCRIPTIVE_EVIDENCE';
 return out;
}
function combinedResearchReportHtml(r,escape){
 const report=combinedResearchReport(r);
 const fmt=v=>Number.isFinite(v)?v.toFixed(1):'Unavailable';
 const row=(k,v)=>'<p class="rowlabels"><strong>'+escape(k)+':</strong> '+escape(v)+'</p>';
 const refs=(rows,relation)=>rows.filter(x=>x.relation===relation).map(x=>x.method+' · '+x.label+' '+fmt(x.value)).join('; ')||'None available';
 return '<section id="combinedEvidenceReport"><h3>Combined three-step evidence report</h3>'+
 row('Research status',report.status.replaceAll('_',' '))+
 row('Historical references above line',refs(report.historical,'ABOVE'))+
 row('Historical references below line',refs(report.historical,'BELOW'))+
 row('Historical references equal to line',refs(report.historical,'EQUAL'))+
 row('Observed historical range (L10 20th–80th percentile)',report.observedBand?fmt(report.observedBand.low)+'–'+fmt(report.observedBand.high):'Unavailable')+
 row('Conditional assumptions above line',refs(report.conditional,'ABOVE'))+
 row('Conditional assumptions below line',refs(report.conditional,'BELOW'))+
 row('Conditional assumptions equal to line',refs(report.conditional,'EQUAL'))+
 row('Conditional performance range',report.conditionalRange?fmt(report.conditionalRange.low)+'–'+fmt(report.conditionalRange.high):'Unavailable')+
 row('Conflicts and sensitivity',report.conflicts.join(' ')||'No configured conflict detected; not proof of agreement.')+
 row('Evidence gaps',report.gaps.join(' ')||'No configured sample/context gap detected.')+
 '<p class="research-limit">Historical frequencies and conditional ranges are not future probabilities. References overlap and are not independent votes. No combined probability, forecast range, or recommendation.</p></section>';
}
function combinedContextHtml(r,escape){
 if(r.status!=='DESCRIPTIVE_RESEARCH')return '<p>Combined research unavailable for this selection.</p>';
 const fmt=v=>Number.isFinite(v)?v.toFixed(1):'Unavailable';
 const row=(k,v)=>'<p class="rowlabels"><strong>'+escape(k)+':</strong> '+escape(v)+'</p>';
 return '<h3>Combined research context</h3>'+row('Selected statistic and line',r.stat+' · '+fmt(r.line))+
 row('Comparison defense',(r.choice.team||'Unavailable')+' · '+r.choice.mode.replaceAll('_',' '))+
 row('Upcoming opponent',r.choice.upcoming||'Unavailable')+
 row('Context alignment',r.contextAligned?'Comparison matches upcoming schedule context':'Comparison is not established as the upcoming matchup')+
 row('Deep Dive',r.deep.games+' games · weighted historical reference '+fmt(r.deep.historical))+
 row('Scenarios',r.scenarios.scenarios.length+' conditional assumptions · not probabilities')+
 row('Trait Match',r.trait.status.replaceAll('_',' ')+' · opponent average '+fmt(r.trait.opponent?.average))+
 combinedResearchReportHtml(r,escape)+
 '<p class="research-limit">Research only. No combined probability or numerical adjustment. Manual comparisons and hypothetical scenarios are not confirmed game-day evidence.</p>';
}


if(typeof module!=='undefined')module.exports={combinedResearchReport};
