'use strict';
// Deep Dive workspace renderer. All markup text provided by user datasets is escaped by caller.
// A retrospective cohort checkpoint, not a certification of player-specific future coverage.
function ddCohortEvidenceGate(group,playerGames){
 if(!group||group.status!=='DESCRIPTIVE_COVERAGE_AUDIT'||
    !Number.isFinite(group.conformal_radius)||group.conformal_radius<0||
    !Number.isFinite(group.observed_coverage)||group.observed_coverage<0||group.observed_coverage>1||
    !Number.isFinite(group.test_mae)||
    group.calibration_tests<80||group.test_games<50||group.test_players<15||
    playerGames<10)return {status:'INSUFFICIENT_EVIDENCE',reason:'Missing cohort audit, required sample depth, or valid coverage statistics.'};
 if(group.observed_coverage<0.8)return {status:'BELOW_TARGET',reason:'Observed 2026 coverage fell below the historical 80% target; do not treat this as a reliable player prediction.'};
 return {status:'DESCRIPTIVE_TARGET_MET',reason:'The retrospective cohort met its coverage target; prospective and player-specific calibration remain unverified.'};
}
function ddViewHtml(p,profiles,line,tab,escape,format,snapInfo=null,snapStatus='Verified snap evidence not available',audit=null,quality=null,qualityStatus='Opportunity quality evidence not available',sourceContext='unverified',injuryPayloads=[],injuryStatus='Historical injury archive not loaded.'){
 const x=deepDiveWorkspace(p,profiles,line);
 const safe=v=>escape(String(v===undefined||v===null?'Unavailable':v));
 const num=v=>v===null||v===undefined||!Number.isFinite(v)?'Unavailable':format(v);
 const value=(v,label,sub='')=>'<div class="dd3-card"><strong>'+num(v)+'</strong><span>'+safe(label)+'</span>'+(sub?'<small>'+safe(sub)+'</small>':'')+'</div>';
 const grid=items=>'<div class="dd3-grid">'+items.join('')+'</div>';
 const para=t=>'<p>'+safe(t)+'</p>';
 const missing=t=>'<div class="dd3-missing">'+safe(t)+'</div>';
 const title=(t,d)=>'<h4>'+safe(t)+'</h4>'+para(d);
 const alternative=x.alternatives;
 const auditKey=({'Rushing Yards':'rushing_yards','Receiving Yards':'receiving_yards','Passing Yards':'passing_yards','Receptions':'receptions','Targets':'targets','Carries':'carries'})[p.stat];
 const verifiedHosted=sourceContext==='hosted'&&x.source==='imported'&&x.sport==='NFL';
 const observedAudit=verifiedHosted&&audit?.version==='deep-dive-cross-season-v2'&&audit?.calibration_year===2025&&audit?.test_year===2026&&auditKey?audit.groups?.[auditKey]:null;
 const cohortGate=ddCohortEvidenceGate(observedAudit,x.n);
 const audited=cohortGate.status!=='INSUFFICIENT_EVIDENCE'&&Number.isFinite(alternative?.historical);
 const radius=audited?observedAudit.conformal_radius:null;
 const lower=radius===null?null:alternative.historical-radius,upper=radius===null?null:alternative.historical+radius;
 const calibratedDisplay=audited?title('Cohort evidence status: '+cohortGate.status,cohortGate.reason)+grid([value(alternative.historical,'Historical player projection'),value(radius,'2025 cohort error radius'),value(lower,'Reference lower estimate'),value(upper,'Reference upper estimate')])+para('2026 out-of-time observed cohort coverage: '+(100*observedAudit.observed_coverage).toFixed(1)+'% across '+observedAudit.test_games+' eligible player-games; 2025 calibration n='+observedAudit.calibration_tests+'. This is a descriptive cohort interval, NOT a certified player-specific 80% prediction interval.')+para('Line '+line+': '+(line<lower?'below':line>upper?'above':'inside')+' the descriptive cohort band. This DOES NOT imply an Over/Under probability.'):missing('Cross-season cohort interval evidence unavailable: '+cohortGate.reason+' No calibrated next-game prediction is claimed.');
 const diag=x.rollingRangeAudit;
 const diagnosticDisplay=diag?.available?title('Chronological range diagnostic','Earlier 20 player-game residuals set a fixed 80%-target error radius. Later forecasts evaluate coverage without refitting.')+
  grid([value(diag.radius,'Frozen absolute-error radius'),value(diag.calibrationCount,'Earlier calibration tests'),value(diag.evaluationCount,'Later evaluation tests'),value(diag.observedCoverage*100,'Observed later coverage (%)')])+
  para(diag.status==='MET_IN_THIS_SAMPLE'?'Sample coverage met the 80% diagnostic threshold.':'Sample coverage was below the 80% diagnostic threshold.')+
  para(diag.warning):missing('Chronological range diagnostic unavailable: '+(diag?.reason||'Insufficient data.'));
 const estimateRows=alternative?alternative.estimates.map(v=>'<tr><td>'+safe(v.label)+'</td><td>'+num(v.value)+'</td><td>'+num(v.value===null?null:v.value-line)+'</td><td>'+safe(v.note)+'</td></tr>').join(''):'';
 const estimates='<div class="dd3-scroll"><table><thead><tr><th>Reference</th><th>Value</th><th>Vs. line</th><th>Method</th></tr></thead><tbody>'+estimateRows+'</tbody></table></div>';
 const conflicts=alternative?.conflicts?.length?alternative.conflicts.map(v=>'<div class="dd3-conflict"><strong>'+safe(v.title)+'</strong>'+para(v.detail)+'</div>').join(''):para('No numerical conflict trigger fired. This does not establish a reliable prediction.');
 const bounds=alternative?.band?grid([value(alternative.band.low,'L10 20th percentile'),value(alternative.band.high,'L10 80th percentile')])+para('Observed prior-game quantiles only. These are NOT a calibrated 80% future-performance interval. The line is '+alternative.lineRelation+'.'):missing('A historical range needs at least eight recorded games.');
 const snapMarkup=snapInfo&&snapInfo.matched?title('Verified historical offensive participation','Only matched GSIS player ID, team, season and week records are shown.')+grid([value(snapInfo.avgSnaps,'Average offensive snaps (last 5 matched)'),value(snapInfo.avgPct===null?null:100*snapInfo.avgPct,'Average offense snap share (%)'),value(snapInfo.matched,'Verified player-games'),value(snapInfo.lastSeason,'Most recent covered season')])+para('No 2026 snap observations in this feed. These are past participation measurements, not future playing-time projections.'):missing('Verified player-week snap records unavailable for this profile. '+snapStatus);
 const qualityEvidence=quality?title('Observed high-value opportunities','Last five matched player-game opportunities from nflverse play-by-play, not an opponent or future-game model.')+grid([value(quality.metrics.chances,'Matched opportunities'),value(quality.metrics.redZone,'Red-zone opportunities (inside 20)'),value(quality.metrics.goalLine,'Goal-line carries (inside 5)'),value(quality.metrics.deep,'Deep targets (20+ air yards)'),value(quality.metrics.air,'Total recorded air yards'),value(quality.games,'Matched historical games'),value(quality.perGame?.chances,'Opportunities / game (last five)'),value(quality.perGame?.redZone,'Red-zone chances / game'),value(quality.highValueRate===null?null:quality.highValueRate*100,'Red-zone share of opportunities (%)'),value(quality.coefficientOfVariation===null?null:quality.coefficientOfVariation*100,'Opportunity volatility CV (%)'),value(quality.coverage===null?null:quality.coverage*100,'Historical quality data coverage (%)')])+para('Opportunity source: '+qualityStatus+'. CV is historical workload variability, not a calibrated forecast. Missing target depth for unrecorded passes cannot be reconstructed.'):missing('High-value PBP measurements unavailable for this profile. '+qualityStatus);
 const shareEvidence=x.recentShare!==null?grid([value(x.recentShare*100,'Last five team opportunity share (%)'),value(x.previousShare===null?null:x.previousShare*100,'Previous five team opportunity share (%)'),value(x.shareGames,'Available share games'),value(x.seasonCount,'Historical seasons represented')])+para('Team share = player recorded opportunities / sum of team recorded opportunities in the same game. It measures opportunity concentration; it does NOT measure chance location, target depth, blocking quality or next-game usage.'):missing('Insufficient valid team opportunity totals for historical share calculations.');
 const volume=x.volumeLabel&&x.paired.length?grid([value(x.recentVolume,'Recent five opportunities'),value(x.previousVolume,'Previous five opportunities'),value(x.rate,'Production per opportunity'),value(x.paired.length,'Valid paired games')]):missing('A valid matched attempts, carries, or targets series is not available.');
 const h2h='<div class="dd3-scroll"><table><thead><tr><th>Opponent</th><th>Games</th><th>Average</th><th>Over line</th><th>Avg opportunities</th></tr></thead><tbody>'+x.opponentHistory.map(v=>'<tr><td>'+safe(v.opponent)+'</td><td>'+v.games.length+'</td><td>'+num(v.mean)+'</td><td>'+v.over+'/'+v.games.length+'</td><td>'+num(v.meanVolume)+'</td></tr>').join('')+'</tbody></table></div>';
 const historyRows=(records)=>'<div class="dd3-scroll"><table><thead><tr><th>Season / Week</th><th>Result</th><th>Opportunities</th><th>Line comparison</th></tr></thead><tbody>'+records.map(r=>'<tr><td>'+safe(r.season+' · W'+r.week)+'</td><td>'+num(r.value)+'</td><td>'+num(r.volume)+'</td><td>'+safe(r.value>line?'Above':r.value<line?'Below':'Equal')+'</td></tr>').join('')+'</tbody></table></div>';
 const weighting=grid([value(x.last10,'Last ten average (55% weight)'),value(x.last5,'Last five average (30% weight)'),value(x.seasonMean,'All-games average (15% weight)'),value(alternative?.historical??null,'Exploratory weighted baseline')]);
 const validate=grid([value(x.backtest.length,'Strict prior-only player-game tests'),value(x.developmentMae,'Earlier rolling historical MAE'),value(x.holdoutMae,'Final two tests MAE'),value(x.holdoutOpportunityMae,'Last two opportunity MAE')])+para('Small rolling tests are descriptive, not independent external validation. The player eligibility filter itself may use future season-wide observations.');
 const summary=()=>{
  const relation=v=>!Number.isFinite(v)||!Number.isFinite(line)?'Unavailable':v>line?'Above line':v<line?'Below line':'Equal to line';
  const references=[alternative?.historical,alternative?.opportunity].filter(Number.isFinite);
  const disagreement=Number.isFinite(line)&&references.some(v=>v>line)&&references.some(v=>v<line);
  const state=!alternative||x.n<5?'Insufficient historical evidence':disagreement?'References straddle the selected line':alternative.conflicts.length?'Conflicting historical evidence':'Descriptive historical evidence';
  return title('Research summary',state)+grid([
   value(x.n,'Recorded games'),value(x.n?100*x.wins/x.n:null,'Historical over rate (%)'),
   value(x.n?100*x.losses/x.n:null,'Historical under rate (%)'),value(x.ties,'Equal to line'),
   value(alternative?.historical??null,'Weighted reference',relation(alternative?.historical)),
   value(alternative?.opportunity??null,'Opportunity reference',relation(alternative?.opportunity))
  ])+para('Historical frequencies include equal results in the denominator. They are not next-game probabilities.')+
  (disagreement?missing('The historical and opportunity references are on opposite sides of the line. Neither is a validated forecast.'): '')+
  para('Future player-specific calibrated range: unavailable. Cohort interval evidence, where eligible, is shown separately below.');
 };
 const sections={
 injury:()=>typeof injuryResearchView==='function'?injuryResearchView(p,injuryPayloads,sourceContext,escape)+para(injuryStatus):missing('Historical injury renderer unavailable.'),
 overview:()=>title('Deep Dive at a glance','Everything here concerns the player’s own historical performance, not upcoming matchups or game scripts.')+
  summary()+grid([value(x.last10,'L10 average'),value(alternative?.historical??null,'Weighted historical reference'),value(alternative?.opportunity??null,'Opportunity-based reference'),value(line,'Selected research line')])+bounds+calibratedDisplay+
  title('Evidence disagreements','Conflicts remain visible; a higher historical average is not itself a next-game Over probability.')+conflicts,
 performance:()=>title('Historical performance','Game results compared with the selected research line.')+grid([value(x.seasonMean,'All recorded games mean'),value(x.last5,'Last five average'),value(x.last10,'Last ten average'),value(x.median,'Last ten median')])+grid([value(x.wins,'Historical overs'),value(x.losses,'Historical unders'),value(x.ties,'Equal to line'),value(x.n,'Player-game count')])+historyRows(x.rows.slice(-15).reverse().map(r=>({...r,volume:x.paired.find(a=>ddwId(a)===ddwId(r))?.volume??null}))),
 trends:()=>title('Historical trend quality','Compare changes in recent production and available workload.')+grid([value(x.last5,'Recent five average'),value(x.previous5,'Prior five average'),value(x.recentChange,'Recent change'),value(x.recentVolume,'Recent opportunity volume')])+conflicts,
 volume:()=>title('Opportunity volume','Player-level passing attempts, rushing carries or receiving targets from completed games.')+volume,
 quality:()=>title('Opportunity quality and concentration','High-value chances are measured directly when matched player-level PBP exists; team share captures opportunity concentration.')+qualityEvidence+shareEvidence+missing('Routes run, defender tracking, and detailed blocking/coverage quality remain unavailable without a licensed or verified source.'),
 role:()=>title('Role and usage','Historical opportunities, share of team workload and verified offensive participation where available; projected playing time belongs to Scenarios.')+volume+shareEvidence+snapMarkup+missing('Routes, starter status and timestamped role changes are not connected.'),
 efficiency:()=>title('Historical efficiency','Output per observed opportunity; extreme rates may regress.')+grid([value(x.rate,'Production / opportunity'),value(x.paired.length,'Paired games'),value(x.alternatives?.efficiency??null,'Recent output / opportunity')])+conflicts,
 expected:()=>title('Opportunity-derived output','Descriptive player-history estimate plus observed high-value opportunity evidence. This does not yet fit a separate validated expected-yards model.')+estimates+qualityEvidence+missing('An expected-production model conditioned on location and target depth must be independently validated before it replaces the baseline.'),
 sustainability:()=>title('Production sustainability','Checks whether workload, efficiency and production changes move together.')+conflicts+volume,
 stability:()=>title('Statistical stability','Standard deviation measures historical variability, not a probability of reaching the line.')+grid([value(x.std,'Last ten standard deviation'),value(x.median,'Last ten median'),value(x.n,'Sample size')])+bounds,
 weighting:()=>title('Historical weighting','Fixed exploratory 55% L10 / 30% L5 / 15% all-games blend, with overlapping L5/L10 information.')+weighting+missing('Adaptive weights require frozen development and genuinely untouched test periods before adoption.'),
 tendencies:()=>title('Player-only tendencies','Recorded production patterns and observed workload trends; opponent explanations are reserved for Trait Match.')+grid([value(x.recentChange,'L5 minus prior L5'),value(x.recentVolume,'Recent opportunity rate'),value(x.rate,'Output per opportunity')])+conflicts,
 projection:()=>title('Alternative statistical estimates','Compare the historical baseline, opportunity estimate, and observed reference band with the selected research line.')+estimates+bounds+title('Out-of-time cohort interval check','2025 residuals are tested on the 2026 cohort without changing the historical model.')+calibratedDisplay+diagnosticDisplay,
 validation:()=>title('Historical validation','Rolling prior-only tests of the player-history estimate, without odds or selected betting lines.')+validate+title('Cross-season cohort audit','2025 residual interval tested on eligible 2026 games.')+calibratedDisplay+diagnosticDisplay,
 evidence:()=>title('Evidence quality','Missing inputs and retrospective selection risks are shown explicitly.')+grid([value(x.n,'Player games'),value(x.paired.length,'Paired opportunity games'),value(x.opponentHistory.length,'Historical opponents'),value(snapInfo?.matched??0,'Verified snap-matched games')])+para(snapStatus)+x.missing.filter(m=>!m.startsWith('Multi-season archive')).map(missing).join('')+x.warnings.map(para).join(''),
 h2h:()=>title('Historical head-to-head results','Actual prior player games grouped by recorded opponent. Opponent defensive explanation is reserved for Trait Match.')+(x.opponentHistory.length?h2h+para('Seasons with observed player records: '+x.seasonCount+'. Opponent comparisons reflect only recorded history; no future game is assumed.')+x.opponentHistory.map(v=>'<details class="dd3-h2h"><summary>'+safe(v.opponent)+' · '+v.games.length+' game(s)</summary>'+historyRows(v.games.slice().reverse())+'</details>').join(''):missing('Opponent identities or previous head-to-head games are unavailable.'))
 };
 const active=sections[tab]?tab:'overview';
 return '<section class="dd3"><div class="dd3-top"><div><span class="dd3-eyebrow">DEEP DIVE · PLAYER RESEARCH</span><h3>Deep Dive 3.8</h3></div><span class="dd3-pill">'+(x.source==='imported'?'HISTORICAL DATA':'DEMO — NOT EVIDENCE')+'</span></div>'+
 '<p>Analyze the selected '+safe(p.stat)+' line of <strong>'+num(line)+'</strong> without mixing in future-game Scenarios or defensive Trait Match.</p>'+
 '<div class="dd3-tabs" role="group" aria-label="Deep Dive categories">'+[...DEEP_DIVE_TABS,['injury','Injury research']].map(([id,label])=>'<button type="button" data-deep-dive-tab="'+id+'" aria-pressed="'+(active===id)+'" class="'+(active===id?'selected':'')+'">'+safe(label)+'</button>').join('')+'</div>'+
 '<div class="dd3-content">'+sections[active]()+'</div>'+
 '<p class="dd3-footer">All outputs are descriptive research. Unsupported features display unavailable. No certified player-specific future interval, market line verification, or Over/Under recommendation is claimed.</p></section>';
}
