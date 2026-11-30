'use strict';
function scenarioReport(study,context,line){
 const rows=(study?.scenarios||[]).filter(r=>Number.isFinite(r.estimate));
 const valid=Number.isFinite(line);
 const above=valid?rows.filter(r=>r.estimate>line):[],below=valid?rows.filter(r=>r.estimate<line):[],equal=valid?rows.filter(r=>r.estimate===line):[];
 const names=rs=>rs.map(r=>r.label).join(', ')||'None in modeled assumptions';
 const fmt=n=>Number.isFinite(n)?n.toFixed(1):'Unavailable';
 const lines=[
 ['Conditional evidence',!valid||!rows.length?'Insufficient evidence':above.length&&below.length?'Assumptions fall on opposite sides of the line':'No strict line-straddling among modeled assumptions'],
 ['Above line under assumptions',valid&&rows.length?names(above):'Unavailable'],
 ['Below line under assumptions',valid&&rows.length?names(below):'Unavailable'],
 ['Equal to line under assumptions',valid&&rows.length?names(equal):'Unavailable'],
 ['Illustrative range',rows.length?fmt(Math.min(...rows.map(r=>r.estimate)))+'–'+fmt(Math.max(...rows.map(r=>r.estimate))):'Unavailable'],
 ['Opportunities to reach line',study?.failurePoint?fmt(study.failurePoint.requiredOpportunities)+' '+study.failurePoint.type:'Unavailable'],
 ['Game, weather and injury evidence',scenarioAutoContextText(context)],
 ['Interpretation','Conditional assumptions are not probabilities. Actual kickoff participation, weather effects and teammate workload redistribution are not predicted. No numerical adjustments from current context.']
 ];
 return lines;
}
function scenarioReportHtml(study,context,line,escape){
 return scenarioReport(study,context,line).map(([k,v])=>'<p class="scenario-note"><strong>'+escape(k)+':</strong> '+escape(v)+'</p>').join('');
}
