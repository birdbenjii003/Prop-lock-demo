'use strict';
function injuryResearchView(p,payloads,source,escape){
 const safe=v=>escape(String(v));
 const notice=t=>'<div class="dd3-missing">'+safe(t)+'</div>';
 const heading='<h4>Historical teammate injury research</h4><p>Retrospective comparisons only. Absence candidates are not confirmed game-day inactive players. Current injury status is unverified; projection adjustments are disabled.</p>';
 if(source!=='hosted'||p?.source!=='imported'||p?.sport!=='NFL'||!/^id:[0-9]{2}-[0-9]{7}$/.test(p.playerKey||''))return heading+notice('Requires a hosted NFL profile with an exact GSIS identifier.');
 if(typeof injuryResearchLookup!=='function')return heading+notice('Historical injury lookup unavailable.');
 const r=injuryResearchLookup(payloads,p.playerKey.slice(3));
 if(r.status==='invalid_or_unavailable')return heading+notice('Historical research archive unavailable or invalid.');
 if(!r.rows.length)return heading+notice('No eligible historical comparisons for this player in '+r.covered_seasons.join(', ')+'.');
 const labels={targets:'Targets',carries:'Carries',snaps:'Offensive snaps',snap_share:'Snap share',observed_targets_share:'Observed target share',observed_carries_share:'Observed carry share'};
 const groups=new Map();
 for(const row of r.rows){
  const key=[row.season,row.team,row.teammate_id].join(' · ');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 let html=heading+'<p>Historical seasons: '+safe(r.covered_seasons.join(', '))+'. Teammate identifiers refer to historical team membership, not current rosters. Observed opportunity shares are not independently verified team totals.</p>';
 for(const [key,rows] of groups){
  html+='<details class="dd3-h2h"><summary>'+safe(key)+' · '+rows.length+' metrics</summary><div class="dd3-scroll"><table><thead><tr><th>Metric</th><th>Present mean / n</th><th>Absence candidate mean / n</th><th>Difference</th><th>Matched difference / pairs</th><th>Evidence</th></tr></thead><tbody>';
  for(const row of rows){
   const share=row.metric.endsWith('_share');
   const fmt=(v,delta=false)=>v===null?'Unavailable':(v*(share?100:1)).toFixed(2)+(share?(delta?' pp':'%'):'');
   html+='<tr><td>'+safe(labels[row.metric])+'</td><td>'+safe(fmt(row.present_mean)+' / '+row.present_n)+'</td><td>'+safe(fmt(row.absence_candidate_mean)+' / '+row.absence_candidate_n)+'</td><td>'+safe(fmt(row.difference,true))+'</td><td>'+safe(fmt(row.matched_difference,true)+' / '+row.matched_n)+'</td><td>'+safe(row.evidence_label)+'</td></tr>';
  }
  html+='</tbody></table></div></details>';
 }
 return html;
}
if(typeof module!=='undefined'&&module.exports)module.exports={injuryResearchView};
