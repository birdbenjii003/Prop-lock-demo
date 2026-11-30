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
function traitMatchHtml(e,line,escape){
 const fmt=n=>Number.isFinite(n)?n.toFixed(1):'Unavailable';
 const row=(label,s)=>'<p class="trait-note"><strong>'+escape(label)+':</strong> '+(s?.n?escape(fmt(s.average)+' average · '+s.above+' above / '+s.below+' below / '+s.equal+' equal · '+s.n+' recorded player-games'):'Unavailable')+'</p>';
 return '<h4>Player traits vs opponent tendencies</h4>'+
 '<p class="trait-note">Selected research line: '+escape(fmt(line))+'. '+(e.status==='DESCRIPTIVE_MATCHUP'?'Descriptive evidence available.':'Insufficient evidence for matchup comparison.')+'</p>'+
 row('Player recent production (up to 10)',e.player)+row('Comparable players against this defense',e.opponent)+row('Comparable players against other defenses',e.reference)+row('Personal head-to-head',e.headToHead)+
 (e.conflict?'<p class="trait-note">Conflict: player and opponent averages fall on opposite sides of the line.</p>':'')+
 '<p class="trait-note">Selected player excluded from defensive cohorts. Role inferred from activity. Historical frequencies are not future probabilities; coverage schemes, assignments and future suppression are unverified.</p>';
}
