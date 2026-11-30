'use strict';
// Observed historical frequencies, not probabilities or scheme assignments.
function traitMatchEvidence(p,profiles,defense,line){
 const base={status:'INSUFFICIENT_EVIDENCE',player:null,opponent:null,reference:null,headToHead:null,conflict:false,projection_enabled:false};
 if(p?.source!=='imported'||p.sport!=='NFL'||!Number.isFinite(line)||!/^([A-Z]{2,3})$/.test(defense||'')||!/^id:00-\d{7}$/.test(p.playerKey||''))return base;
 const valid=r=>Number.isFinite(r?.value)&&Number.isInteger(r.season)&&Number.isInteger(r.week)&&r.week>=1&&r.week<=18&&/^[A-Z]{2,3}$/.test(r.team||'')&&/^[A-Z]{2,3}$/.test(r.opp||'')&&r.team!==r.opp;
 function summary(rows){
  const n=rows.length;
  return {n,players:new Set(rows.map(r=>r.player)).size,games:new Set(rows.map(r=>[r.season,r.week,r.opp].join(':'))).size,average:n?rows.reduce((s,r)=>s+r.value,0)/n:null,above:rows.filter(r=>r.value>line).length,below:rows.filter(r=>r.value<line).length,equal:rows.filter(r=>r.value===line).length};
 }
 function unique(profiles){
  const map=new Map(),duplicates=new Set();
  for(const x of profiles){
   if(!/^id:00-\d{7}$/.test(x.playerKey||''))continue;
   for(const r of x.records||[]){
    if(!valid(r))continue;
    const key=[x.playerKey,r.season,r.week].join(':');
    if(map.has(key))duplicates.add(key);
    map.set(key,{...r,player:x.playerKey});
   }
  }
  return [...map].filter(([k])=>!duplicates.has(k)).map(([,r])=>r);
 }
 const own=unique([p]).sort((a,b)=>a.season-b.season||a.week-b.week);
 const cohort=unique(profiles.filter(x=>x.source==='imported'&&x.sport==='NFL'&&x.stat===p.stat&&x.position===p.position&&x.playerKey!==p.playerKey));
 const player=summary(own.slice(-10)),headToHead=summary(own.filter(r=>r.opp===defense));
 const opponent=summary(cohort.filter(r=>r.opp===defense)),reference=summary(cohort.filter(r=>r.opp!==defense));
 const enough=s=>s.n>=8&&s.games>=3&&s.players>=3;
 const ready=player.n>=5&&enough(opponent)&&enough(reference)&&p.position&&p.position!=='Unknown';
 const playerDirection=player.average===null?0:Math.sign(player.average-line);
 const opponentDirection=opponent.average===null?0:Math.sign(opponent.average-line);
 return {...base,player,opponent,reference,headToHead,status:ready?'DESCRIPTIVE_MATCHUP':'INSUFFICIENT_EVIDENCE',conflict:!!(ready&&playerDirection*opponentDirection<0)};
}
function traitMatchReport(e,line){
 const out={support:[],resistance:[],neutral:[],gaps:[],status:'INSUFFICIENT_EVIDENCE',projection_enabled:false};
 const valid=Number.isFinite(line);
 const usable=s=>s&&s.n>0&&Number.isFinite(s.average);
 if(!valid){out.gaps.push('Research line unavailable.');return out;}
 if(e.status!=='DESCRIPTIVE_MATCHUP'){out.gaps.push('Minimum player and comparable-defense sample requirements not met.');return out;}
 if(!usable(e.player)||!usable(e.opponent)||!usable(e.reference)){out.gaps.push('Required comparison data unavailable.');return out;}
 function compare(label,s,threshold){
  const destination=s.average>threshold?out.support:s.average<threshold?out.resistance:out.neutral;
  destination.push(label+' averaged '+s.average.toFixed(1)+' versus '+threshold.toFixed(1)+' (n='+s.n+').');
 }
 compare('Recent player production',e.player,line);
 compare('Comparable players against this defense',e.opponent,line);
 compare('Defense allowance versus other-defense reference',e.opponent,e.reference.average);
 if(usable(e.headToHead)&&e.headToHead.n>=3)compare('Personal head-to-head',e.headToHead,line);
 else out.gaps.push('Personal head-to-head sample below three games.');
 out.status=out.support.length&&out.resistance.length?'MIXED_HISTORICAL_EVIDENCE':out.support.length?'HIGHER_PRODUCTION_EVIDENCE':out.resistance.length?'LOWER_PRODUCTION_EVIDENCE':'NEUTRAL_HISTORICAL_EVIDENCE';
 return out;
}
function traitMatchReportHtml(e,line,escape){
 const report=traitMatchReport(e,line);
 const list=(label,items)=>'<p class="trait-note"><strong>'+escape(label)+':</strong> '+escape(items.join(' ')||'None identified from eligible comparisons')+'</p>';
 const status={INSUFFICIENT_EVIDENCE:'Insufficient evidence',MIXED_HISTORICAL_EVIDENCE:'Mixed historical evidence',HIGHER_PRODUCTION_EVIDENCE:'Historical evidence of higher production',LOWER_PRODUCTION_EVIDENCE:'Historical evidence of lower production',NEUTRAL_HISTORICAL_EVIDENCE:'Neutral historical evidence'}[report.status];
 return '<h4>Unified Trait Match report</h4><p class="trait-note"><strong>'+escape(status)+'</strong></p>'+
 list('Evidence supporting higher production',report.support)+list('Evidence supporting lower production',report.resistance)+list('Equal references',report.neutral)+list('Evidence gaps',report.gaps)+
 '<p class="trait-note">These overlapping descriptive comparisons are not independent votes, causal defensive effects, or calibrated predictions. No projection adjustment.</p>';
}
function traitMatchHtml(e,line,escape){
 const fmt=n=>Number.isFinite(n)?n.toFixed(1):'Unavailable';
 const row=(label,s)=>'<p class="trait-note"><strong>'+escape(label)+':</strong> '+(s?.n?escape(fmt(s.average)+' average · '+s.above+' above / '+s.below+' below / '+s.equal+' equal · '+s.n+' recorded player-games'):'Unavailable')+'</p>';
 return '<h4>Player traits vs opponent tendencies</h4>'+
 '<p class="trait-note">Selected research line: '+escape(fmt(line))+'. '+(e.status==='DESCRIPTIVE_MATCHUP'?'Descriptive evidence available.':'Insufficient evidence for matchup comparison.')+'</p>'+
 traitMatchReportHtml(e,line,escape)+row('Player recent production (up to 10)',e.player)+row('Comparable players against this defense',e.opponent)+row('Comparable players against other defenses',e.reference)+row('Personal head-to-head',e.headToHead)+
 (e.conflict?'<p class="trait-note">Conflict: player and opponent averages fall on opposite sides of the line.</p>':'')+
 '<p class="trait-note">Selected player excluded from defensive cohorts. Role inferred from activity. Historical frequencies are not future probabilities; coverage schemes, assignments and future suppression are unverified.</p>';
}

function traitUpcomingOpponent(p,context,now=Date.now()){
 const identity=context?.identity,g=context?.game?.game;
 if(context?.status!=='TEAM_CONTEXT_CORROBORATED'||identity?.status!=='ID_CORROBORATED'||identity.team!==p?.team||identity.gsisId!==scenarioGsisId(p)||!scenarioGsisId(p))return null;
 const checked=Date.parse(identity.checkedAt),kick=Date.parse(g?.date);
 if(!Number.isFinite(checked)||checked>now||now-checked>=900000||!Number.isFinite(kick)||kick<=now||kick>now+16*86400000||!g?.eventId||!Array.isArray(g.teams)||g.teams.length!==2)return null;
 const teams=g.teams.map(t=>t.abbreviation);
 if(teams.some(t=>!/^[A-Z]{2,3}$/.test(t))||new Set(teams).size!==2||!teams.includes(p.team))return null;
 return teams.find(t=>t!==p.team);
}
function traitOpponentChoice(p,teams,manual,context,now=Date.now()){
 const upcoming=traitUpcomingOpponent(p,context,now);
 if(manual&&teams.includes(manual))return {team:manual,mode:'MANUAL',upcoming};
 if(upcoming)return {team:upcoming,mode:'SCHEDULE_CONTEXT',upcoming};
 return {team:teams.includes(p.opp)?p.opp:teams[0]||null,mode:'HISTORICAL_ONLY',upcoming:null};
}
