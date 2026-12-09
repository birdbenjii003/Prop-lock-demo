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
 const sources=nbaScenarioSources||{};
 const currentContext=nbaGameContext(profile,sources.roster,sources.schedule);
 const extension=window.nbaCurrentHistory.extend(profile,sources.recentHistory,currentContext);
 if(extension.added)add('p','Recent completed appearances appended: '+extension.added+'; intervening season coverage incomplete. Imported history remains unchanged.');
 else if(sources.recentHistory)add('p','Recent history: '+(extension.reason||extension.status));
 // Keep prior-season baseline and calibration separate until contiguous history is verified.
 const combined=window.nbaScenariosCombined(profile,line,{...(nbaScenarioSources||{}),profiles:nbaProfiles,customMinutes:raw===''?null:Number(raw)});
 const r=combined.baseline||{status:'UNAVAILABLE',scenarios:[]};
 add('p','Combined research: '+combined.status.replaceAll('_',' '));
 add('p','No live forecast or automatic condition-adjusted projection.');
 add('p',r.status.replaceAll('_',' '));
 if(combined.status==='PLAYER_OUT')add('p','Reported OUT: conditional minutes estimates withheld.');
 if(r.scenarios.length&&combined.status!=='PLAYER_OUT'){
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
 add('h3','Combined evidence');
 const c=combined.calibration;
 if(c?.status==='HISTORICAL_INTERVAL_AUDIT'){
  add('p','Historical baseline interval: '+fmt(c.range.low)+'–'+fmt(c.range.high)+'; observed holdout coverage '+fmt(c.observedCoverage*100)+'% ('+c.holdoutCovered+'/'+c.holdoutGames+'). Target '+fmt(c.targetCoverage*100)+'%; not a future coverage guarantee.');
 }else add('p','Historical interval: '+(c?.reason||'Unavailable'));
 for(const [key,label] of [['teamRest','Team rest'],['opponentRest','Opponent rest']]){
  const evidence=combined.conditions?.[key];
  add('p',label+': '+(evidence?.status==='SCHEDULE_OBSERVED'?evidence.daysBetweenGames+' observed days between games; '+(evidence.backToBack?'back-to-back; ':'')+'schedule completeness unverified':evidence?.reason||'Unavailable'));
 }
 for(const [key,label] of [['teamPace','Team pace'],['opponentPace','Opponent pace']]){
  const e=combined.conditions?.[key];add('p',label+': '+(e?.status==='HISTORICAL_ESTIMATE'?fmt(e.averagePossessionsPer48)+' possessions per 48 minutes ('+e.games+' games)':e?.reason||'Unavailable'));
 }
 if(extension.added){const recent=extension.profile.records.filter(x=>!profile.records.some(r=>r.gameId===x.gameId));add('p','Recent retrieved appearances average: '+fmt(recent.reduce((n,r)=>n+r.value,0)/recent.length)+' ('+recent.length+' games; incomplete season).');}
 for(const item of combined.rotation||[]){const e=item.evidence;add('p','Rotation comparison — '+item.playerId+': '+e.status.replaceAll('_',' '));if(e.withTeammate&&e.withoutTeammate){for(const [label,g] of [['With teammate',e.withTeammate],['Without teammate',e.withoutTeammate]])add('p',label+': '+g.games+' games; average '+fmt(g.average)+'; minutes '+fmt(g.averageMinutes)+'; FGA '+fmt(g.averageFGA)+'; FTA '+fmt(g.averageFTA)+'; turnovers '+fmt(g.averageTOV));}}
 if(sources.recentHistory){
  const current=window.nbaCurrentRotation.analyze(profile,line,{context:currentContext,schedule:sources.schedule,roster:sources.roster,history:sources.recentHistory,participation:sources.participation});
  add('h3','Current-season rotation evidence');
  if(current.coverage){const v=current.coverage;add('p','Selected player: '+v.covered+'/'+v.observedFinals+' observed completed games accounted for; '+v.played+' played, '+v.explicitAbsences+' explicit absences, '+v.missing.length+' missing box scores, '+v.unknown.length+' unknown. Schedule completeness unverified.');
   for(const item of current.comparisons){const e=item.evidence;add('p',item.name+': '+e.status.replaceAll('_',' ')+'; with '+(e.withTeammate?.games??0)+' / without '+(e.withoutTeammate?.games??0)+' games.');
    if(e.status==='DESCRIPTIVE_ROTATION_SPLITS'){for(const [label,g] of [['With',e.withTeammate],['Without',e.withoutTeammate]])add('p',label+': average '+fmt(g.average)+'; minutes '+fmt(g.averageMinutes)+'; FGA '+fmt(g.averageFGA)+'; FTA '+fmt(g.averageFTA)+'; turnovers '+fmt(g.averageTOV));if(item.conflict)add('p','Observed cohort averages straddle the research line.');}
   }
  }else add('p',current.reason||'Unavailable');
  add('p','Observed comparisons only; missing rows are not absences. No automatic adjustment.');
 }
 add('p','Player injury: '+(combined.injury?.selectedStatus||combined.injury?.reason||'Not listed or unavailable'));
 if(combined.injury?.status==='MATCHED_REPORT_CONTEXT'){
  add('p','Diagnostic candidate report time: '+combined.injury.reportedAt+'; unlisted status is unknown.');
  for(const e of combined.injury.teammates||[])add('p','Teammate: '+e.name+' — '+e.status+(e.historicalWorkload?' · observed recent minutes '+fmt(e.historicalWorkload.averageMinutes):''));
 }
 add('p','Opponent injury: '+(combined.opponentInjury?.status||'Unavailable')+(combined.opponentInjury?.reason?' — '+combined.opponentInjury.reason:''));
 for(const e of combined.opponentInjury?.players||[])add('p','Opponent: '+e.name+' — '+e.status);
 add('h3','ESPN general injury listings — not confirmed game availability');
 const general=nbaScenarioSources?.espnGeneral;
 for(const [key,label] of [['team','Selected team'],['opponent','Opponent']]){
  const evidence=general?.[key];
  if(evidence?.status!=='GENERAL_LISTING_ONLY'||Date.now()>=evidence.expiresAt){add('p',label+': '+(evidence?.reason||'Unavailable or expired'));continue;}
  add('p',label+': feed '+evidence.feedTimestamp+'; '+evidence.withheld+' rows withheld. Unlisted players remain unknown.');
  for(const e of evidence.players)add('p',e.name+' — ESPN lists '+e.status+'; entry date '+e.entryDate+' (update time unverified)');
 }
 add('p','ESPN listings do not override official report evidence, establish game-specific OUT status, or adjust numerical estimates.');
 add('p','Evidence conflicts: '+(combined.flags?.length?combined.flags.join('; '):'None detected in supplied evidence'));
 add('p','Missing evidence: '+(combined.missing?.join('; ')||'Unavailable'));
 add('p','Injury candidate delivery is optional; public publication remains disabled. Historical pace and participation require opt-in box-score collection and matching game/player records. Cohort comparisons are descriptive, not forecasts.');
 add('h3','Context and limitations');
 for(const l of r.limitations||['Scenario evidence unavailable.'])add('p',l);
}
