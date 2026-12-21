'use strict';
const fs=require('node:fs'),path=require('node:path');
const {teamSchedule}=require('./ncaab-current-season.cjs');
const {loadCache}=require('./ncaab-current-cache-research.cjs');
const {normalize}=require('./ncaab-history-foundation.cjs');
const {audit}=require('./prop-lock-multisport-calibration.cjs');
const SEASON=2027,MAX_TEAMS=12,MAX_SUMMARIES=96;
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false};
function selectTeams(games,limit=MAX_TEAMS){
 if(!Number.isInteger(limit)||limit<1||limit>MAX_TEAMS)throw Error('INVALID_TEAM_LIMIT');
 const by=new Map(),ids=new Set();
 for(const g of games){
  if(!/^\d+$/.test(g.id)||ids.has(g.id)||g.home===g.away||![g.home,g.away].every(t=>/^\d+$/.test(t)))throw Error('CACHE_GAME_CONFLICT');
  ids.add(g.id);
  for(const t of [g.home,g.away]){const x=by.get(t)??new Set();x.add(g.date);by.set(t,x);}
 }
 // Prefer existing repeated histories; do not select on player performance.
 return [...by].sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0])).slice(0,limit).map(([team,dates])=>({team,cachedDays:dates.size}));
}
// Prior games against a later target opponent identify useful peer trajectories.
function selectTraitTeams(games,completed=new Set(),limit=MAX_TEAMS){
 if(!Number.isInteger(limit)||limit<1||limit>MAX_TEAMS||!(completed instanceof Set))throw Error('INVALID_TRAIT_SELECTION');
 selectTeams(games); // validate retained game identities
 const byTeam=new Map(),targets=[],score=new Map();
 const ordered=[...games].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 for(let i=0;i<ordered.length;){
  let j=i+1;while(j<ordered.length&&ordered[j].date===ordered[i].date)j++;
  const sameDay=ordered.slice(i,j);
  for(const g of sameDay)for(const [team,opponent] of [[g.home,g.away],[g.away,g.home]])if((byTeam.get(team)?.length??0)>=5)targets.push({team,opponent,date:g.date});
  for(const g of sameDay)for(const [team,opponent] of [[g.home,g.away],[g.away,g.home]]){const a=byTeam.get(team)??[];a.push({date:g.date,opponent});byTeam.set(team,a);}
  i=j;
 }
 const targetByOpponent=new Map();
 for(const t of targets){const a=targetByOpponent.get(t.opponent)??[];a.push(t);targetByOpponent.set(t.opponent,a);}
 for(const [team,history] of byTeam){
  if(completed.has(team))continue;
  let opportunities=0,peerGames=0;
  for(const g of history){const matches=(targetByOpponent.get(g.opponent)??[]).filter(t=>t.team!==team&&t.date>g.date);if(matches.length){opportunities+=matches.length;peerGames++;}}
  if(opportunities)score.set(team,{team,cachedDays:new Set(history.map(g=>g.date)).size,peerGames,opportunities});
 }
 return {targetTeamGames:targets.length,teams:[...score.values()].sort((a,b)=>b.opportunities-a.opportunities||b.peerGames-a.peerGames||b.cachedDays-a.cachedDays||a.team.localeCompare(b.team)).slice(0,limit)};
}
function completedScheduleTeams(dir,cache,now=Date.now()){
 const ids=new Set(cache.games.map(g=>g.id)),completed=new Set();
 for(const file of fs.readdirSync(dir).filter(x=>/^calibration-schedule-2027-[1-9]\d*\.json$/.test(x))){
  const team=file.slice('calibration-schedule-2027-'.length,-5),q=teamSchedule(JSON.parse(fs.readFileSync(path.join(dir,file))),team,{season:SEASON,now});
  if(q.status!=='TEAM_SCHEDULE_OBSERVED')throw Error('RETAINED_SCHEDULE_INVALID');
  if(q.games.length&&q.games.every(g=>ids.has(g.id)))completed.add(team);
 }
 return completed;
}
function plan(schedules,existing,limit=MAX_SUMMARIES){
 if(!Number.isInteger(limit)||limit<0||limit>MAX_SUMMARIES||schedules.length>MAX_TEAMS)throw Error('INVALID_SUMMARY_LIMIT');
 const all=new Map(),add=new Map();
 for(const s of schedules){
  if(s.status!=='TEAM_SCHEDULE_OBSERVED')throw Error('TEAM_SCHEDULE_UNVERIFIED');
  for(const g of s.games){
   const old=all.get(g.id)??existing.get(g.id);
   if(old&&(old.start!==g.start||old.home!==g.home||old.away!==g.away))throw Error('SCHEDULE_IDENTITY_CONFLICT');
   all.set(g.id,g);
  }
 }
 // Fill complete observed trajectories first rather than isolated games.
 for(const s of schedules){
  const missing=s.games.filter(g=>!existing.has(g.id)&&!add.has(g.id));
  if(missing.length>limit-add.size)continue;
  for(const g of missing)add.set(g.id,g);
 }
 return [...add.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
}
async function recover(dir,cache,{fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms)),strategy='baseline'}={}){
 if(!['baseline','trait'].includes(strategy))throw Error('INVALID_RECOVERY_STRATEGY');
 const teams=strategy==='trait'?selectTraitTeams(cache.games,completedScheduleTeams(dir,cache,now)).teams:selectTeams(cache.games),existing=new Map(cache.games.map(g=>[g.id,g])),schedules=[];
 let scheduleRequests=0,summaryRequests=0,completed=0;const failures=[];
 const get=async endpoint=>{
  const res=await fetcher('https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/'+endpoint,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});
  if(!res.ok||!res.body)throw Error('HTTP_'+res.status);
  const reader=res.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>8*1024*1024){await reader.cancel();throw Error('BODY_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  await pause(100);return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 };
 const result=()=>({scheduleRequests,summaryRequests,completed,failures,selectedTeams:teams.length,strategy,...flags});
 for(const {team} of teams){
  try{
   const file=path.join(dir,'calibration-schedule-'+SEASON+'-'+team+'.json');
   let raw;if(fs.existsSync(file))raw=JSON.parse(fs.readFileSync(file));else{scheduleRequests++;raw=await get('teams/'+team+'/schedule?season='+SEASON);}
   const q=teamSchedule(raw,team,{season:SEASON,now});if(q.status!=='TEAM_SCHEDULE_OBSERVED'||!q.games.length)throw Error('INVALID_SCHEDULE');
   if(!fs.existsSync(file)){fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);}
   schedules.push(q);
  }catch(e){failures.push({stage:'schedule',team,reason:String(e.message).slice(0,100)});return result();}
 }
 const additions=plan(schedules,existing);
 for(const g of additions){
  try{
   const file=path.join(dir,'game-'+SEASON+'-'+g.id+'.json');
   if(fs.existsSync(file))throw Error('UNREPLAYED_EXISTING_GAME');
   summaryRequests++;const raw=await get('summary?event='+g.id),q=normalize(raw,g,{now});
   if(q.status!=='NORMALIZED_BOX_SCORE')throw Error(q.reason??q.status);
   fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);completed++;
  }catch(e){failures.push({stage:'summary',gameId:g.id,reason:String(e.message).slice(0,100)});break;}
 }
 return {...result(),planned:additions.length};
}
async function main(){
 const dir='.ncaab-current-cache',cache=loadCache({dir,season:SEASON});
 if(cache.withheld.length||cache.games.length<1||cache.games.length!==cache.files)throw Error('CURRENT_RETAINED_CACHE_NOT_VERIFIED');
 const strategy=process.argv.includes('--trait')?'trait':'baseline';
 if(strategy==='trait')console.log('NCAAB_TRAIT_COLLECTION_PLAN',JSON.stringify({games:cache.games.length,...selectTraitTeams(cache.games,completedScheduleTeams(dir,cache)),...flags}));
 const baseline=audit('NCAAB',{rows:cache.rows});console.log('NCAAB_CURRENT_CALIBRATION_BASELINE',JSON.stringify({games:cache.games.length,teams:selectTeams(cache.games),results:baseline.results,...flags}));
 if(process.argv.includes('--collect')){
  if(process.env.NCAAB_EXPLICIT_RECOVERY!=='true')throw Error('EXPLICIT_COLLECTION_REQUIRED');
  const r=await recover(dir,cache,{strategy});console.log('NCAAB_CURRENT_CALIBRATION_RECOVERY',JSON.stringify(r));
  const after=loadCache({dir,season:SEASON});if(after.withheld.length||after.games.length!==cache.games.length+r.completed)throw Error('RECOVERY_CACHE_CONFLICT');
  console.log('NCAAB_CURRENT_CALIBRATION_AUDIT',JSON.stringify({games:after.games.length,...audit('NCAAB',{rows:after.rows})}));
  if(r.failures.length)process.exitCode=1;
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={selectTeams,selectTraitTeams,completedScheduleTeams,plan,recover};
