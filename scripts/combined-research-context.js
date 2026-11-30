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
 '<p class="research-limit">Research only. No combined probability or numerical adjustment. Manual comparisons and hypothetical scenarios are not confirmed game-day evidence.</p>';
}
