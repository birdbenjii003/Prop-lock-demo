'use strict';
function nbaRenderThreeStep(profile,line){
 const out=document.getElementById('nbaThreeStepResult');out.replaceChildren();out.hidden=!profile||!Number.isFinite(line)||line<0;if(out.hidden)return;
 const add=(tag,value,parent=out)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
 const fmt=v=>Number.isFinite(v)?v.toFixed(2):'Unavailable';
 add('h2','Complete three-step research · '+profile.name+' · '+profile.stat);
 const input=document.getElementById('nbaCustomMinutes'),raw=input.value;
 if(input.validity.badInput||raw!==''&&(!Number.isFinite(Number(raw))||Number(raw)<0||Number(raw)>48)){add('p','Enter valid custom regulation minutes or leave blank.');return;}
 const r=window.nbaThreeStep(profile,line,{...(nbaScenarioSources||{}),profiles:nbaProfiles,opponent:document.getElementById('nbaOpponent').value||null,customMinutes:raw===''?null:Number(raw)});
 add('p',r.status.replaceAll('_',' ')+' · line '+line);
 if(!r.references){add('p',r.reason);return;}
 add('p','Research opponent: '+(r.opponent||'Unavailable')+'; historical cutoff '+r.asOf+'.');
 if(r.matchupMismatch)add('p','Manual historical opponent differs from upcoming game. Live scenario references excluded from this report.');
 if(r.status==='REPORTED_PLAYER_OUT')add('p','Official candidate evidence reports OUT; conditional minutes assumptions withheld. Historical evidence is not availability.');
 const table=add('table',''),head=add('tr','',table);for(const v of ['Method','Reference','Value','vs line'])add('th',v,head);
 for(const ref of r.references){const row=add('tr','',table);for(const v of [ref.method,ref.label,fmt(ref.value),ref.relation])add('td',v,row);}
 add('h3','Alternative ranges — not combined');
 for(const range of r.ranges)add('p',range.source+': '+fmt(range.low)+'–'+fmt(range.high));
 add('p','Recent retrieved appearances: '+r.recent.games+'; average '+fmt(r.recent.average)+'; incomplete season.');
 add('p','Trait Match: '+r.traitMatch.status.replaceAll('_',' ')+(r.traitMatch.peerSample?' · '+r.traitMatch.peerSample.games+' comparable appearances':''));
 add('p','Conflicts: '+(r.flags.join('; ')||'None detected in available references'));
 add('p','Missing evidence: '+(r.missing.join('; ')||'None in configured checks'));
 for(const l of r.limitations)add('p',l);
}
