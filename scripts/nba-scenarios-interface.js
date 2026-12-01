'use strict';
function nbaRenderScenarios(profile,line){
 const out=document.getElementById('nbaScenariosResult'),controls=document.getElementById('nbaScenarioControls'),input=document.getElementById('nbaCustomMinutes');
 out.replaceChildren();out.hidden=!profile||!Number.isFinite(line)||line<0;controls.hidden=out.hidden;
 if(out.hidden)return;
 const add=(tag,value,parent=out)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
 const fmt=v=>Number.isFinite(v)?v.toFixed(2):'Unavailable';
 add('h2','Scenarios · '+profile.name+' · '+profile.stat);
 add('p','Research line: '+line);
 const raw=input.value;
 if(input.validity.badInput||raw!==''&&(!Number.isFinite(Number(raw))||Number(raw)<0||Number(raw)>48)){add('p','Enter custom regulation minutes between 0 and 48, or leave blank.');return;}
 const r=nbaScenarios(profile,line,{customMinutes:raw===''?null:Number(raw)});
 add('p',r.status.replaceAll('_',' '));
 if(r.scenarios.length){
  add('p','Recent observed minutes: '+fmt(r.observedRecentMinutes)+' · Historical production per minute: '+fmt(r.rate));
  const table=add('table',''),head=add('tr','',table);
  for(const s of ['Assumption','Minutes','Estimate','vs line'])add('th',s,head);
  for(const s of r.scenarios){const row=add('tr','',table);for(const v of [s.label,fmt(s.minutes),fmt(s.estimate),s.relation])add('td',v,row);}
  add('p','Default conditional range: '+fmt(r.range.low)+'–'+fmt(r.range.high));
  add('p','Minutes to reach line at historical rate: '+fmt(r.requiredMinutes));
  add('p','Minutes for next whole statistic above line: '+fmt(r.strictAboveMinutes));
  if(r.strictAboveMinutes>48)add('p','Above-line threshold exceeds regulation playing time under this assumption.');
  add('p',r.assumptionConflict?'Conditional assumptions straddle the line.':'No configured directional conflict detected.');
 }
 if(r.appearanceGaps){
  add('h3','Observed appearance gaps');
  const table=add('table',''),head=add('tr','',table);
  for(const s of ['Gap','Games','Average','Minutes'])add('th',s,head);
  for(const [key,label] of [['consecutiveDates','Consecutive dates'],['twoDayGap','Two-day gap'],['threePlusDayGap','Three or more days']]){
   const g=r.appearanceGaps[key],row=add('tr','',table);for(const v of [label,String(g.games),fmt(g.average),fmt(g.minutes)])add('td',v,row);
  }
 }
 add('h3','Context and limitations');
 for(const l of r.limitations||['Scenario evidence unavailable.'])add('p',l);
}
