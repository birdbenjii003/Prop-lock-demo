'use strict';
function nbaRenderTrait(profile,line){
 const out=document.getElementById('nbaTraitResult');out.replaceChildren();out.hidden=!profile||!Number.isFinite(line)||line<0;if(out.hidden)return;
 const add=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;out.append(el);};
 const fmt=v=>Number.isFinite(v)?v.toFixed(2):'Unavailable';
 add('h2','Trait Match · '+profile.name+' · '+profile.stat);
 const sources=nbaScenarioSources||{},context=nbaGameContext(profile,sources.roster,sources.schedule);
 const manual=document.getElementById('nbaOpponent').value;
 const opponent=manual||(context.status==='MATCHED_SOURCE_CONTEXT'?context.game.opponent:null);


 const asOf=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const traits=window.nbaTraitCharacteristics.describe(profile,nbaProfiles,{asOf,roster:sources.roster});
 add('h3','Player characteristics');
 if(traits.status==='DESCRIPTIVE_PLAYER_TRAITS'){
  add('p','Current roster position: '+(traits.position?.label||'Unavailable')+'; historical position unverified.');
  add('p','Observed workload: '+traits.workload.replaceAll('_',' ')+'; '+traits.games+' games through '+traits.latestDate+'.');
  for(const [stat,rate] of Object.entries(traits.rates))add('p',stat+' per 36 minutes: '+fmt(rate));
  add('p','Descriptive rate labels: '+(traits.labels.map(x=>x.replaceAll('_',' ')).join('; ')||'No configured high-rate label'));
  for(const l of traits.limitations)add('p',l);
 }else add('p','Characteristics unavailable: '+traits.reason);
 if(!opponent){add('p','Select a historical opponent or enable verified upcoming game context.');return;}
 add('p','Opponent: '+opponent+' — '+(manual?'manual historical comparison':'verified upcoming matchup')+'; line '+line);
 const r=window.nbaTraitMatch(profile,line,{profiles:nbaProfiles,opponent,asOf});
 add('p',r.status.replaceAll('_',' '));
 if(!r.playerTrait){add('p',r.reason);return;}
 const t=r.playerTrait,h=r.headToHead,p=r.peerSample;
 add('p','Recorded workload: '+fmt(t.minutes)+' minutes; '+fmt(t.productionPerMinute)+' per minute; average '+fmt(t.average)+'; '+t.games+' games through '+t.latestDate+'.');
 add('p','Head-to-head: '+h.games+' games; average '+fmt(h.average)+'.');
 add('p','Comparable player appearances: '+p.games+' across '+p.players+' players and '+p.uniqueGames+' games.');
 if(r.status==='DESCRIPTIVE_TRAIT_MATCH'){add('p','Peer average '+fmt(p.average)+'; prior baseline '+fmt(p.meanBaseline)+'; observed change '+fmt(p.meanDelta)+'.');add('p','Above / below / equal line: '+p.above+' / '+p.below+' / '+p.equal+'.');if(r.conflict)add('p','Peer average and selected player average fall on opposite sides of the line.');}
 else add('p','Insufficient sample: at least 15 appearances, five distinct players and five distinct games required.');
 for(const l of r.limitations)add('p',l);
}
