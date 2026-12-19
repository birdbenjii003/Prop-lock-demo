'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {schedule,normalize,profiles}=require('./ncaab-history-foundation.cjs');
const {expandCoverage}=require('./ncaab-coverage-expansion.cjs');
const BASE='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/';
const DATES=Array.from({length:28},(_,i)=>new Date(Date.UTC(2025,10,3+i)).toISOString().slice(0,10));
const EXTENDED_DATES=Array.from({length:42},(_,i)=>new Date(Date.UTC(2025,10,3+i)).toISOString().slice(0,10));
const DENSE_DATES=Array.from({length:84},(_,i)=>new Date(Date.UTC(2025,10,3+i)).toISOString().slice(0,10));
const order=(a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id);
function select(games,target=96,anchorCount=16){
 assert.ok(Number.isInteger(target)&&target>0&&Number.isInteger(anchorCount)&&anchorCount>0);
 const byTeam=new Map(),seen=new Set();
 for(const g of [...games].sort(order)){
  assert.ok(!seen.has(g.id),'Duplicate schedule game: '+g.id);seen.add(g.id);
  for(const t of [g.home,g.away]){const a=byTeam.get(t)??[];a.push(g);byTeam.set(t,a);}
 }
 const anchors=[...byTeam].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0])).slice(0,anchorCount).map(([id])=>id);
 const selected=new Map();
 // Prefer repeated histories: take complete appearances of high-coverage anchor teams,
 // round-robin across teams, then fill any remaining capacity with other games.
 for(let i=0;i<Math.max(0,...anchors.map(t=>byTeam.get(t).length))&&selected.size<target;i++){
  for(const t of anchors){const g=byTeam.get(t)[i];if(g)selected.set(g.id,g);if(selected.size===target)break;}
 }
 for(const g of [...games].sort(order)){if(selected.size===target)break;selected.set(g.id,g);}
 return {games:[...selected.values()].sort(order),anchors};
}
function selectExtended(games){
 const original=select(games.filter(g=>DATES.includes(g.date)),96);
 assert.equal(original.games.length,96,'Original sample incomplete');
 const selected=new Map(original.games.map(g=>[g.id,g])),anchors=original.anchors;
 const byTeam=new Map(anchors.map(t=>[t,[]]));const ids=new Set();
 for(const g of [...games].sort(order)){
  assert.ok(!ids.has(g.id),'Duplicate extended game: '+g.id);ids.add(g.id);
  if(selected.has(g.id))continue;
  for(const t of [g.home,g.away])if(byTeam.has(t))byTeam.get(t).push(g);
 }
 for(let i=0;i<Math.max(0,...anchors.map(t=>byTeam.get(t).length))&&selected.size<192;i++){
  for(const t of anchors){const g=byTeam.get(t)[i];if(g)selected.set(g.id,g);if(selected.size===192)break;}
 }
 for(const g of [...games].sort(order)){if(selected.size===192)break;selected.set(g.id,g);}
 return {games:[...selected.values()].sort(order),anchors};
}

// Build linked opponent/peer histories using only the cached schedule and pre-tip dates.
// Preserve the 192-game sample; add whole evidence packages, never isolated box scores first.
function selectOpponentLinked(games,limit=320){
 const original=selectExtended(games),selected=new Map(original.games.map(g=>[g.id,g]));
 const byTeam=new Map();for(const g of [...games].sort(order))for(const t of [g.home,g.away]){const a=byTeam.get(t)??[];a.push(g);byTeam.set(t,a);}
 const prior=(team,date)=>(byTeam.get(team)??[]).filter(g=>g.date<date);
 const other=(g,t)=>g.home===t?g.away:g.home;
 const packages=[];
 for(const team of original.anchors){
  const targets=original.games.filter(g=>g.home===team||g.away===team).slice(-3).reverse();
  for(const target of targets){
   const opponent=other(target,team),own=prior(team,target.date).slice(-8);
   if(own.length<5)continue;
   const exposures=prior(opponent,target.date).map(g=>({g,peerTeam:other(g,opponent)})).map(x=>({...x,baseline:prior(x.peerTeam,x.g.date).slice(-8)})).filter(x=>x.baseline.length>=5).slice(-7);
   if(exposures.length<5)continue;
   const bundle=new Map([...own,...exposures.flatMap(x=>[x.g,...x.baseline])].map(g=>[g.id,g]));
   packages.push({target,team,opponent,exposures,bundle});
  }
 }
 const contexts=[],usedOpponents=new Set(),usedTeams=new Set();
 while(contexts.length<6){
  const feasible=packages.filter(p=>!usedOpponents.has(p.opponent)&&!usedTeams.has(p.team)).map(p=>({...p,cost:[...p.bundle.keys()].filter(id=>!selected.has(id)).length})).filter(p=>selected.size+p.cost<=limit).sort((a,b)=>b.exposures.length-a.exposures.length||a.cost-b.cost||b.target.date.localeCompare(a.target.date)||a.team.localeCompare(b.team)||a.target.id.localeCompare(b.target.id));
  const p=feasible[0];if(!p)break;
  for(const [id,g] of p.bundle)selected.set(id,g);
  contexts.push({gameId:p.target.id,date:p.target.date,team:p.team,opponent:p.opponent,exposureGames:p.exposures.map(x=>({gameId:x.g.id,date:x.g.date,peerTeam:x.peerTeam,baselineGames:x.baseline.map(g=>g.id)})),added:p.cost});
  usedTeams.add(p.team);usedOpponents.add(p.opponent);
 }
 return {games:[...selected.values()].sort(order),anchors:original.anchors,contexts};
}


function selectDenseLinked(games,limit=448){
 const original=selectOpponentLinked(games.filter(g=>EXTENDED_DATES.includes(g.date))),selected=new Map(original.games.map(g=>[g.id,g]));
 const byTeam=new Map(),seen=new Set();for(const g of [...games].sort(order)){assert.ok(!seen.has(g.id),'Duplicate dense schedule game');seen.add(g.id);for(const t of [g.home,g.away]){const a=byTeam.get(t)??[];a.push(g);byTeam.set(t,a);}}
 const prior=(team,date)=>(byTeam.get(team)??[]).filter(g=>g.date<date),other=(g,t)=>g.home===t?g.away:g.home;
 const packages=[];
 for(const team of original.anchors)for(const target of (byTeam.get(team)??[]).filter(g=>g.date>EXTENDED_DATES.at(-1)).slice(-6).reverse()){
  const opponent=other(target,team),own=prior(team,target.date).slice(-10);if(own.length<8)continue;
  const exposures=prior(opponent,target.date).map(g=>({g,peerTeam:other(g,opponent)})).map(x=>({...x,baseline:prior(x.peerTeam,x.g.date).slice(-8)})).filter(x=>x.baseline.length>=5).slice(-16);
  if(exposures.length<12)continue;
  const bundle=new Map([target,...own,...exposures.flatMap(x=>[x.g,...x.baseline])].map(g=>[g.id,g]));
  packages.push({target,team,opponent,exposures,bundle});
 }
 const addedContexts=[],usedTeams=new Set(),usedOpponents=new Set();
 while(addedContexts.length<2){
  const p=packages.filter(p=>!usedTeams.has(p.team)&&!usedOpponents.has(p.opponent)).map(p=>({...p,cost:[...p.bundle.keys()].filter(id=>!selected.has(id)).length})).filter(p=>selected.size+p.cost<=limit).sort((a,b)=>b.exposures.length-a.exposures.length||a.cost-b.cost||b.target.date.localeCompare(a.target.date)||a.team.localeCompare(b.team)||a.target.id.localeCompare(b.target.id))[0];
  if(!p)break;for(const [id,g] of p.bundle)selected.set(id,g);
  addedContexts.push({gameId:p.target.id,date:p.target.date,team:p.team,opponent:p.opponent,exposureGames:p.exposures.map(x=>({gameId:x.g.id,date:x.g.date,peerTeam:x.peerTeam,baselineGames:x.baseline.map(g=>g.id)})),added:p.cost});
  usedTeams.add(p.team);usedOpponents.add(p.opponent);
 }
 return {games:[...selected.values()].sort(order),anchors:original.anchors,contexts:[...original.contexts,...addedContexts],denseContexts:addedContexts.length};
}

async function batch({dir='.ncaab-cache',dates=DATES,target=96,budget=32,offline=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 assert.ok(Array.isArray(dates)&&dates.length>0&&new Set(dates).size===dates.length&&dates.every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d)&&Number.isInteger(budget)&&budget>=1&&budget<=32);
 let requests=0,reused=0,blocker=null;
 if(!offline)fs.mkdirSync(dir,{recursive:true});
 const entries=[],rows=[],scheduleWithheld=[],results=[],teamEvidence=new Map();
 const read=name=>{const p=path.join(dir,name);return fs.existsSync(p)?JSON.parse(fs.readFileSync(p,'utf8')):null;};
 const save=(name,raw)=>{const p=path.join(dir,name),tmp=p+'.tmp';fs.writeFileSync(tmp,JSON.stringify(raw));fs.renameSync(tmp,p);};
 async function get(url){
  if(offline||requests>=budget)return null;
  if(requests)await pause(300);
  requests++;
  const r=await fetcher(url,{signal:AbortSignal.timeout(15000),credentials:'omit',redirect:'error'});
  if(!r.ok)throw Error('HTTP_'+r.status);
  const reader=r.body?.getReader();if(!reader)throw Error('BODY_MISSING');
  let bytes=0,body='';const d=new TextDecoder();
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4000000){await reader.cancel();throw Error('BODY_LIMIT');}body+=d.decode(value,{stream:true});}body+=d.decode();}finally{reader.releaseLock();}
  return JSON.parse(body);
 }
 for(const date of dates){
  const name='schedule-'+date+'.json';let raw=read(name),cached=raw!==null;
  try{
   if(!cached){raw=await get(BASE+'scoreboard?groups=50&limit=100&dates='+date.replaceAll('-',''));if(!raw)break;}
   const q=schedule(raw,{date,now});if(q.status!=='DESCRIPTIVE_SCHEDULE')throw Error(q.reason);
   if(cached)reused++;else save(name,raw);
   entries.push({date,games:q.games.length,events:q.events});scheduleWithheld.push(...q.withheld);results.push(...q.games);
  }catch(e){blocker={stage:'SCHEDULE',date,reason:String(e.message).slice(0,120)};break;}
 }
 let planned={games:[],anchors:[]};
 if(entries.length===dates.length&&!blocker){
  planned=target===512?expandCoverage(results,selectDenseLinked(results),target):target===448?selectDenseLinked(results):target===320?selectOpponentLinked(results):target===192?selectExtended(results):select(results,target);
  if((target===448||target===512)&&!planned.denseContexts)blocker={stage:'DENSE_OPPONENT_PLAN',reason:'NO_FEASIBLE_DENSE_CONTEXT'};
  if(target===320&&!planned.contexts.length)blocker={stage:'OPPONENT_LINKED_PLAN',reason:'NO_FEASIBLE_SCHEDULE_CONTEXT'};
  // Count/revalidate already cached games first, before spending the next request budget.
  const orderedGames=[...planned.games].sort((a,b)=>Number(fs.existsSync(path.join(dir,'game-'+b.id+'.json')))-Number(fs.existsSync(path.join(dir,'game-'+a.id+'.json')))||order(a,b));
  for(const g of orderedGames){
   if(blocker)break;
   const name='game-'+g.id+'.json';let raw=read(name),cached=raw!==null;
   try{
    if(!cached){raw=await get(BASE+'summary?event='+g.id);if(!raw)break;}
    const q=normalize(raw,g,{now});
    if(q.status!=='NORMALIZED_BOX_SCORE'){blocker={stage:'BOX_SCORE',gameId:g.id,reason:q.reason??q.status,diagnostic:q.diagnostic??null,withheld:q.withheld??[],playerKeys:raw?.boxscore?.players?.map(t=>t.statistics?.map(s=>s.keys))??null};break;}
    if(cached)reused++;else save(name,raw);
    rows.push(...q.rows);
    const evidence=require('./ncaab-team-reconciliation.cjs').reconcile(raw,q.rows);teamEvidence.set(g.id,{...evidence,date:g.date});
    entries.push({gameId:g.id,rows:q.rows.length,withheld:q.withheld.length,teams:[g.home,g.away]});
   }catch(e){blocker={stage:'BOX_SCORE',gameId:g.id,reason:String(e.message).slice(0,120)};break;}
  }
 }
 const p=profiles(rows);
 if(p.status==='UNAVAILABLE')blocker={stage:'HISTORY',reason:p.reason};
 const appearances=new Map();
 for(const r of rows){const a=appearances.get(r.playerKey)??[];a.push(r);appearances.set(r.playerKey,a);}
 const depth={},currentTeamDepth={};
 for(const n of [5,8,10]){depth[n]=[...appearances.values()].filter(a=>a.length>=n).length;currentTeamDepth[n]=[...appearances.values()].filter(a=>{a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const t=a.at(-1).team;let i=a.length-1;while(i>0&&a[i-1].team===t)i--;return a.length-i>=n;}).length;}
 const scheduleDays=entries.filter(x=>x.date).length,completed=entries.filter(x=>x.gameId);
 const effectiveTarget=target>=320&&planned.games.length?planned.games.length:target;
 const report={status:blocker?'BLOCKED':scheduleDays===dates.length&&planned.games.length===effectiveTarget&&completed.length===effectiveTarget&&p.status==='NORMALIZED_HISTORY'?'BOUNDED_HISTORY_READY':'BATCH_INCOMPLETE',target:effectiveTarget,requestedMaximum:target,peerContexts:planned.contexts??[],denseContexts:planned.denseContexts??0,coverageContexts:planned.coverageContexts??0,baseGames:planned.baseGames??null,addedGames:planned.addedGames??0,scheduleDays,scheduleTarget:dates.length,eligibleScheduleGames:results.length,scheduleWithheld,selected:planned.games.length,completed:completed.length,anchors:planned.anchors,teams:new Set(completed.flatMap(x=>x.teams)).size,rows:rows.length,players:appearances.size,depth,currentTeamDepth,withheld:completed.reduce((s,r)=>s+r.withheld,0),statTypes:new Set((p.profiles??[]).map(x=>x.stat)).size,requests,reused,blocker,offline,fullSeasonVerified:false,conferenceCoverageVerified:false,productionEnabled:false};
 return {report,rows,teamEvidence};
}
async function main(){
 const mode=process.env.NCAAB_MODE||'collect';assert.ok(['collect','audit','research'].includes(mode));
 const target=Number(process.env.NCAAB_HISTORY_TARGET||96);assert.ok([96,192,320,448,512].includes(target),'Unsupported target');
 const dates=target>=448?DENSE_DATES:target>=192?EXTENDED_DATES:DATES;
 const offline=mode!=='collect',budget=Number(process.env.NCAAB_REQUEST_BUDGET||32),{report,rows}=await batch({offline,budget,target,dates});
 console.log('NCAAB_EXPANDED_HISTORY',JSON.stringify(report));
 if(report.blocker)throw Error('NCAAB collection blocked; inspect diagnostic before retry');
 if(offline){assert.equal(report.requests,0);assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.statTypes,11);}
 if(mode==='research'||(mode==='collect'&&target>=192&&report.status==='BOUNDED_HISTORY_READY')){
  let auditRows=rows;
  if(!offline){const cached=await batch({offline:true,target,dates});assert.equal(cached.report.requests,0);assert.equal(cached.report.status,'BOUNDED_HISTORY_READY');auditRows=cached.rows;console.log('NCAAB_EXTENDED_OFFLINE_RECHECK',JSON.stringify(cached.report));}
  const result=require('./ncaab-research-audit.cjs').audit(auditRows,report.peerContexts);assert.equal(Object.keys(result.results).length,11);console.log('NCAAB_RESEARCH_INTEGRATION_AUDIT',JSON.stringify(result));
 }
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={batch,select,selectExtended,selectOpponentLinked,selectDenseLinked,DATES,EXTENDED_DATES,DENSE_DATES};
