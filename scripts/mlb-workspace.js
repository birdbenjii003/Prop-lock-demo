'use strict';
(function(){
const E=globalThis.mlbResearchEngine,$=id=>document.getElementById(id);
const names={108:'Angels',109:'Diamondbacks',110:'Orioles',111:'Red Sox',112:'Cubs',113:'Reds',114:'Guardians',115:'Rockies',116:'Tigers',117:'Astros',118:'Royals',119:'Dodgers',120:'Nationals',121:'Mets',133:'Athletics',134:'Pirates',135:'Padres',136:'Mariners',137:'Giants',138:'Cardinals',139:'Rays',140:'Rangers',141:'Blue Jays',142:'Twins',143:'Phillies',144:'Braves',145:'White Sox',146:'Marlins',147:'Yankees',158:'Brewers'};
function option(el,value,label){const o=document.createElement('option');o.value=value;o.textContent=label;el.append(o);}
for(const key of ['team','opponent','currentTeam']){if(key!=='team')option($(key),'','Not selected');for(const id of E.TEAMS)option($(key),id,names[id]);}
$('team').value='147';
let rows=[],feeds=[],profiles=[],result=null,view='combined',busy=false;
function reset(){result=null;$('output').textContent='Run research for the selected inputs.';}
function setBusy(v){busy=v;$('load').disabled=v;$('run').disabled=v||!$('player').value;for(const k of ['team','end','search','player','stat','line','opponent','role','custom','currentTeam'])$(k).disabled=v;}
async function get(path,limit){const r=await fetch('https://statsapi.mlb.com/api/'+path,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Source HTTP '+r.status);const reader=r.body.getReader(),parts=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('Response limit exceeded');parts.push(value);}}finally{await reader.cancel().catch(()=>{});}const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length;}return JSON.parse(new TextDecoder().decode(bytes));}
function filterPlayers(){const q=$('search').value.toLowerCase(),previous=$('player').value;$('player').replaceChildren();for(const p of profiles.filter(p=>p.name.toLowerCase().includes(q)))option($('player'),p.key,p.name+' — '+p.role+' · '+p.games+' games');if([...$('player').options].some(o=>o.value===previous))$('player').value=previous;stats();}
function stats(){const p=profiles.find(p=>p.key===$('player').value);$('stat').replaceChildren();if(p)for(const stat of E.fields[p.role])option($('stat'),stat,stat);$('role').value='';$('run').disabled=busy||!p;reset();}
$('search').oninput=filterPlayers;$('player').onchange=stats;
for(const k of ['stat','line','opponent','role','custom','currentTeam'])$(k).onchange=reset;
for(const k of ['team','end'])$(k).onchange=()=>{rows=[];feeds=[];profiles=[];filterPlayers();$('status').textContent='Inputs changed. Load games again.';};
$('load').onclick=async()=>{if(busy)return;rows=[];feeds=[];profiles=[];filterPlayers();setBusy(true);$('status').textContent='Retrieving completed games…';try{
 const end=$('end').value,ts=Date.parse(end),team=Number($('team').value);
 if(!Number.isFinite(ts)||ts>=Date.now())throw Error('Choose a historical date');
 const start=new Date(ts-34*86400000).toISOString().slice(0,10);
 const schedule=E.schedule(await get('v1/schedule?sportId=1&teamId='+team+'&startDate='+start+'&endDate='+end+'&gameType=R',4000000)).filter(g=>(g.home===team||g.away===team)&&g.date<=end&&g.date>=start).slice(-12);
 const prepared=new Map();
 const c=await E.collect(schedule,{limit:12,load:async g=>{const f=E.prepare(await get('v1.1/game/'+g.gameId+'/feed/live',12000000),g);prepared.set(g.gameId,f);return f.raw;}});
 rows=c.completed.flatMap(id=>prepared.get(id).rows);feeds=c.completed.map(id=>prepared.get(id).evidence);
 const map=new Map();for(const r of rows){if(r.team!==String(team))continue;const key=r.playerKey+':'+r.role,p=map.get(key)||{key,playerKey:r.playerKey,role:r.role,name:r.name,games:0};p.games++;map.set(key,p);}
 profiles=[...map.values()].sort((a,b)=>a.name.localeCompare(b.name));filterPlayers();
 $('status').textContent=c.completed.length+' / '+schedule.length+' sampled games accepted; '+c.failures.length+' failed. '+profiles.length+' player-role profiles. This is a bounded sample, not full-season coverage.';
 }catch(e){$('status').textContent='Source unavailable: '+e.message+'. No fabricated data.';}finally{setBusy(false);}};
function render(){if(!result)return;const headings={combined:'Full report',deepDive:'Deep Dive',scenarios:'Scenarios',traitMatch:'Trait Match'};$('heading').textContent=headings[view];const x=result;if(!x.deepDive){$('output').textContent=JSON.stringify(x,null,2);return;}const data=view==='combined'?{status:x.status,references:x.references,ranges:x.ranges,flags:x.flags,missing:x.missing,currentContext:x.currentContext,limitations:x.limitations,projection_enabled:x.projection_enabled}:view==='deepDive'?{...x.deepDive,baseball:x.baseball,starterHand:x.handEvidence,advanced:x.advanced?.deepDive}:view==='scenarios'?{...x.scenarios,historicalConditions:x.advanced?.scenarios,currentContext:x.currentContext}: {...x.traitMatch,pitchEvidence:x.advanced?.traitMatch,currentContext:x.currentContext};$('output').textContent=JSON.stringify(data,null,2);}
$('tabs').onclick=e=>{const b=e.target.closest('button[data-view]');if(!b)return;view=b.dataset.view;for(const t of $('tabs').querySelectorAll('button'))t.setAttribute('aria-pressed',String(t===b));render();};
$('run').onclick=async()=>{if(busy)return;const p=profiles.find(p=>p.key===$('player').value);if(!p)return;setBusy(true);reset();try{const line=$('line').valueAsNumber,custom=$('custom').value===''?null:$('custom').valueAsNumber;const opts={playerKey:p.playerKey,role:p.role,stat:$('stat').value,line,asOf:new Date().toISOString().slice(0,10),opponent:$('opponent').value||null,pitchingRole:p.role==='PITCHER'?$('role').value||null:null,customExposure:custom,feeds};result=$('currentTeam').value?await E.research(rows,opts,{team:Number($('currentTeam').value)}):E.run(rows,opts);render();}catch(e){$('output').textContent='Research unavailable: '+e.message;}finally{setBusy(false);}};
})();
