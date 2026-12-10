'use strict';
const nbaEl=id=>document.getElementById(id);
let nbaProfiles=[],nbaPlayers=[];
const nbaFmt=v=>Number.isFinite(v)?v.toFixed(1):'Unavailable';
function nbaOption(select,value,label){const o=document.createElement('option');o.value=value;o.textContent=label;select.append(o);}
function nbaClear(){nbaContextSelect(null,{force:true});nbaEl('nbaCustomMinutes').value='';nbaRenderScenarios(null,NaN);nbaRenderTrait(null,NaN);nbaRenderThreeStep(null,NaN);nbaProfiles=[];nbaPlayers=[];nbaEl('nbaControls').hidden=true;nbaEl('nbaResult').hidden=true;nbaEl('nbaResult').replaceChildren();}
let nbaLoadToken=0;
let nbaCacheQueue=Promise.resolve();
function nbaQueue(operation){const next=nbaCacheQueue.catch(()=>{}).then(operation);nbaCacheQueue=next;return next;}
function nbaActivate(text,origin){
 if(typeof text!=='string'||new Blob([text]).size>20_000_000)throw Error('Dataset exceeds 20 MB limit.');
 const result=nbaHistoryFoundation(JSON.parse(text));
 if(result.status!=='NORMALIZED_HISTORY'||result.issues.invalid||result.issues.duplicate)throw Error('Invalid or duplicate historical records. Import rejected.');
 nbaProfiles=result.profiles;
 nbaPlayers=[...new Map(nbaProfiles.map(p=>[p.playerKey,{key:p.playerKey,name:p.name,team:p.team}])).values()].sort((a,b)=>a.name.localeCompare(b.name));
 nbaEl('nbaStatus').textContent=origin+': '+result.acceptedGames+' recorded player-games; '+nbaPlayers.length+' players. '+result.issues.nonparticipation+' zero-minute rows excluded. Source provenance and completeness not independently verified by this page.';
 nbaEl('nbaSearch').value='';nbaEl('nbaLine').value='';nbaEl('nbaControls').hidden=false;nbaSearchPlayers();
}
nbaEl('nbaFile').onchange=async()=>{
 const file=nbaEl('nbaFile').files[0];if(!file)return;
 const token=++nbaLoadToken;nbaClear();
 const clear=nbaQueue(nbaCacheClear).then(()=>true,()=>false);
 try{
 if(file.size>20_000_000)throw Error('File exceeds 20 MB limit.');
 let text=await file.text();if(token!==nbaLoadToken)return;
 let audit=null;
 if(/\.csv$/i.test(file.name)){audit=nbaNormalizeSourceCsv(text);text=JSON.stringify(audit.rows);}
 nbaActivate(text,'Local user-supplied dataset');
 if(audit)nbaEl('nbaStatus').textContent+=' CSV coverage: '+audit.teams+' teams, '+audit.games+' games, '+audit.quarantine.length+' missing-minute rows excluded. Historical completion inferred from source, not independently corroborated.';
 const saved=await clear;if(token!==nbaLoadToken)return;
 if(!saved){nbaEl('nbaStatus').textContent+=' Local cache could not be cleared; reload may restore an older dataset.';return;}
 try{await nbaQueue(()=>nbaCacheWrite(text));if(token===nbaLoadToken)nbaEl('nbaStatus').textContent+=' Saved on this browser for automatic reload.';}
 catch(e){if(token===nbaLoadToken)nbaEl('nbaStatus').textContent+=' Local storage unavailable; session only.';}
 }catch(e){const cleared=await clear;if(token===nbaLoadToken){nbaClear();nbaEl('nbaStatus').textContent='Import failed: '+e.message+(cleared?'':' Older saved data may remain because local storage is unavailable.');}}
};
nbaEl('nbaForget').onclick=async()=>{
 const token=++nbaLoadToken;nbaClear();nbaEl('nbaFile').value='';
 try{await nbaQueue(nbaCacheClear);if(token===nbaLoadToken)nbaEl('nbaStatus').textContent='Saved dataset cleared. Import a file to begin.';}
 catch(e){if(token===nbaLoadToken)nbaEl('nbaStatus').textContent='Could not clear saved dataset. Browser storage may retain it.';}
};
async function nbaRestore(){
 const token=++nbaLoadToken;
 try{
 const saved=await nbaCacheRead();if(token!==nbaLoadToken)return;
 if(!saved){nbaEl('nbaStatus').textContent='No saved dataset. Import normalized JSON once to begin.';return;}
 if(saved.version!==1)throw Error('Unsupported cache version');
 nbaActivate(saved.text,'Automatically restored local dataset');
 }catch(e){if(token===nbaLoadToken){nbaClear();nbaEl('nbaStatus').textContent='Saved dataset unavailable: '+e.message+'. Import normalized JSON to begin.';}}
}
function nbaSearchPlayers(){
 const q=nbaEl('nbaSearch').value.trim().toLowerCase(),select=nbaEl('nbaPlayer'),previous=select.value;
 select.replaceChildren();const matches=nbaPlayers.filter(p=>(p.name+' '+p.key+' '+p.team).toLowerCase().includes(q));
 for(const p of matches)nbaOption(select,p.key,p.name+' · '+p.team+' · '+p.key);
 if(matches.some(p=>p.key===previous))select.value=previous;
 nbaSelectPlayer();
}
let nbaScenarioPlayerKey=null;
function nbaSelectPlayer(){
 const key=nbaEl('nbaPlayer').value;if(key!==nbaScenarioPlayerKey){nbaEl('nbaCustomMinutes').value='';nbaScenarioPlayerKey=key;}
 const profiles=nbaProfiles.filter(p=>p.playerKey===nbaEl('nbaPlayer').value),stat=nbaEl('nbaStat'),previous=stat.value;
 stat.replaceChildren();for(const p of profiles)nbaOption(stat,p.stat,p.stat);
 if(profiles.some(p=>p.stat===previous))stat.value=previous;
 const opp=nbaEl('nbaOpponent');opp.replaceChildren();nbaOption(opp,'','No opponent selected');
 for(const t of [...new Set(profiles.flatMap(p=>p.records.map(r=>r.opp)))].sort())nbaOption(opp,t,t);
 nbaRender();
}
function nbaRender(){
 const out=nbaEl('nbaResult');out.replaceChildren();out.hidden=false;
 const p=nbaProfiles.find(p=>p.playerKey===nbaEl('nbaPlayer').value&&p.stat===nbaEl('nbaStat').value);
 nbaContextSelect(p);
 const raw=nbaEl('nbaLine').value,line=Number(raw);
 const add=(tag,value,parent=out)=>{const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;};
 nbaRenderScenarios(p,raw.trim()?line:NaN);nbaRenderTrait(p,raw.trim()?line:NaN);nbaRenderThreeStep(p,raw.trim()?line:NaN);
 if(!p||!raw.trim()||!Number.isFinite(line)||line<0){add('p','Select a player and enter a valid research line.');return;}
 const r=nbaDeepDive(p,line,{opponent:nbaEl('nbaOpponent').value||null});
 add('h2',p.name+' · '+p.stat);add('p','Research line: '+line+' | Latest recorded game: '+(r.latestDate||'Unavailable'));
 add('p',r.status.replaceAll('_',' '));
 const table=add('table',''),header=add('tr','',table);for(const s of ['Sample','Games','Avg','Above','Below','Equal','Min'])add('th',s,header);
 for(const [label,s] of [['All',r.all],['L5',r.last5],['L10',r.last10],['L20',r.last20],['H2H',r.headToHead]]){if(!s)continue;const tr=add('tr','',table);for(const v of [label,s.games,nbaFmt(s.average),s.games?(100*s.above/s.games).toFixed(1)+'%':'—',s.games?(100*s.below/s.games).toFixed(1)+'%':'—',s.equal,nbaFmt(s.minutes)])add('td',String(v),tr);}
 add('h3','Recorded production and minutes');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 320 180');svg.setAttribute('role','img');svg.setAttribute('aria-label','Last ten recorded games versus selected line');
 const rows=p.records.slice(-10),max=Math.max(1,line,...rows.map(r=>r.value));
 const shape=(tag,attrs,label)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(label!==undefined)e.textContent=label;svg.append(e);return e;};
 rows.forEach((g,i)=>{const x=12+i*30,h=g.value/max*120;shape('rect',{x,y:145-h,width:20,height:h,fill:g.value>line?'#65c990':'#8295ad'});shape('text',{x:x+10,y:Math.max(12,140-h),'text-anchor':'middle',fill:'currentColor','font-size':10},String(g.value));shape('text',{x:x+10,y:162,'text-anchor':'middle',fill:'currentColor','font-size':8},g.date.slice(5));});
 shape('line',{x1:0,x2:320,y1:145-line/max*120,y2:145-line/max*120,stroke:'#f5bf7c','stroke-dasharray':'4 3'});out.append(svg);
 add('p','Recent average minutes: '+nbaFmt(r.last5.minutes)+' · Recent production per minute: '+nbaFmt(r.last10.perMinute));
 add('p','Weighted historical reference: '+nbaFmt(r.historical));add('p','Minutes-based reference: '+nbaFmt(r.minutesReference));add('p','Observed historical range: '+(r.band?nbaFmt(r.band.low)+'–'+nbaFmt(r.band.high):'Unavailable'));
 add('h3','Conflicts and limitations');add('p',r.conflicts.length?r.conflicts.map(x=>x.replaceAll('_',' ')).join('; '):'No configured conflict detected.');
 for(const l of r.limitations)add('p',l);
}
nbaEl('nbaSearch').oninput=nbaSearchPlayers;nbaEl('nbaPlayer').onchange=nbaSelectPlayer;nbaEl('nbaStat').onchange=nbaRender;nbaEl('nbaCustomMinutes').oninput=nbaRender;nbaEl('nbaLine').oninput=nbaRender;nbaEl('nbaOpponent').onchange=nbaRender;

document.addEventListener('nba-scenario-context',()=>{const p=nbaProfiles.find(p=>p.playerKey===nbaEl('nbaPlayer').value&&p.stat===nbaEl('nbaStat').value);const raw=nbaEl('nbaLine').value;nbaRenderScenarios(p,raw.trim()?Number(raw):NaN);nbaRenderTrait(p,raw.trim()?Number(raw):NaN);nbaRenderThreeStep(p,raw.trim()?Number(raw):NaN);});
nbaRestore();
