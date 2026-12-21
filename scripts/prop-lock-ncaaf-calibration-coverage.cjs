'use strict';
// Bounded recovery for historical college-football calibration only.
// Plan from cached final schedules; fill only selected missing summaries on explicit request.
const fs=require('node:fs'),path=require('node:path');
const {schedule,inspect}=require('./ncaaf-source-foundation.cjs');
const {normalize}=require('./ncaaf-stat-foundation.cjs');
const {EXTENDED,loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {audit}=require('./prop-lock-multisport-calibration.cjs');
const TARGET=480,MAX_NEW=96;
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false};
function plan(games,existing,{target=TARGET,maxNew=MAX_NEW}={}){
 if(!Array.isArray(games)||!(existing instanceof Set)||!Number.isInteger(target)||target<existing.size||target>TARGET||!Number.isInteger(maxNew)||maxNew<0||maxNew>MAX_NEW)throw Error('INVALID_COVERAGE_PLAN');
 const ids=new Map(),teams=new Map(),dates=[...new Set(games.map(g=>g.date))].sort();
 for(const g of games){
  if(!/^\d+$/.test(g.id??'')||ids.has(g.id)||!/^\d{4}-\d\d-\d\d$/.test(g.date??'')||g.home===g.away||!g.home||!g.away)throw Error('SCHEDULE_IDENTITY_CONFLICT');
  ids.set(g.id,g);for(const team of [g.home,g.away]){if(!teams.has(team))teams.set(team,[]);teams.get(team).push(g);}
 }
 if([...existing].some(id=>!ids.has(id))||dates.length<10)throw Error('COMPLETE_RETAINED_SCHEDULE_REQUIRED');
 const cal=dates[Math.floor(dates.length*.5)],hold=dates[Math.floor(dates.length*.75)],selected=new Set(existing),limit=Math.min(target,existing.size+maxNew);
 const summary=set=>{
  let calGames=0,holdGames=0,teamsWithBoth=0,teamsWithEight=0;const calIds=new Set(),holdIds=new Set();
  for(const games of teams.values()){
   const picked=games.filter(g=>set.has(g.id)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
   if(picked.length>=8)teamsWithEight++;
   let c=0,h=0;
   for(let i=5;i<picked.length;i++){const g=picked[i];if(g.date>=hold){h++;holdIds.add(g.id);}else if(g.date>=cal){c++;calIds.add(g.id);}}
   calGames+=c;holdGames+=h;if(c&&h)teamsWithBoth++;
  }
  return {selectedGames:set.size,teamsWithEight,teamsWithBoth,calibrationTeamGames:calGames,holdoutTeamGames:holdGames,calibrationDistinctGames:calIds.size,holdoutDistinctGames:holdIds.size};
 };
 const before=summary(selected);
 // Full known trajectories first. Rank on date-balanced opportunity, not stat results.
 const count=()=>summary(selected),score=s=>4*Math.min(s.calibrationDistinctGames,s.holdoutDistinctGames)+s.calibrationDistinctGames+s.holdoutDistinctGames+2*s.teamsWithBoth;
 const anchors=[...teams.entries()].filter(([,g])=>g.length>=8).sort(([a],[b])=>a.localeCompare(b));
 while(selected.size<limit){
  let best=null,baseline=score(count());
  for(const [team,trajectory] of anchors){
   const missing=trajectory.filter(g=>!selected.has(g.id));if(!missing.length||missing.length>limit-selected.size)continue;
   const candidate=new Set([...selected,...missing.map(g=>g.id)]);
   const gain=score(summary(candidate))-baseline,efficiency=gain/missing.length;
   if(gain>0&&(!best||efficiency>best.efficiency||efficiency===best.efficiency&&team<best.team))best={team,missing,efficiency};
  }
  if(!best)break;for(const g of best.missing)selected.add(g.id);
 }
 // Never consume remaining allowance on isolated games merely to reach a count.
 const additions=[...selected].filter(id=>!existing.has(id)).map(id=>ids.get(id)).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {status:additions.length?'COVERAGE_EXPANSION_PLANNED':'NO_ADDITIONAL_BALANCED_TRAJECTORY',dates:{calibrationStart:cal,holdoutStart:hold},before,after:summary(selected),newSummaryRequests:additions.length,additions,...flags};
}
function readSchedules(dir,now=Date.now()){
 const games=[];
 for(const d of EXTENDED){const file=path.join(dir,'scoreboard-'+d+'.json');if(!fs.existsSync(file))throw Error('RETAINED_SCOREBOARD_MISSING:'+d);const q=schedule(JSON.parse(fs.readFileSync(file)),{asOf:d,now});if(q.status!=='BOUNDED_SCHEDULE')throw Error('RETAINED_SCOREBOARD_INVALID:'+d);games.push(...q.games);}
 return games;
}
async function fill(dir,additions,{fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 if(!Array.isArray(additions)||additions.length>MAX_NEW||additions.some(g=>!/^\d+$/.test(g?.id??'')||g.status!=='FINAL')||new Set(additions.map(g=>g.id)).size!==additions.length)throw Error('REQUEST_BUDGET_EXCEEDED');
 let requests=0,completed=0;const failed=[];
 for(const game of additions){
  const file=path.join(dir,'game-'+game.id+'.json');if(fs.existsSync(file))continue;
  try{
   requests++;const res=await fetcher('https://site.api.espn.com/apis/site/v2/sports/football/college-football/summary?event='+game.id,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});
   if(!res.ok||!res.body)throw Error('HTTP_'+res.status);
   const reader=res.body.getReader();const chunks=[];let bytes=0;try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>8*1024*1024){await reader.cancel();throw Error('RESPONSE_TOO_LARGE');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
   const raw=JSON.parse(Buffer.concat(chunks).toString('utf8')),verified=inspect(raw,game,{now}),parsed=normalize(raw,game,{now});
   if(verified.status!=='SOURCE_BOX_IDENTITY_VERIFIED'||parsed.status!=='NORMALIZED_OBSERVED_STATS'||new Set(parsed.rows.map(r=>r.team)).size!==2)throw Error('SUMMARY_EVIDENCE_INVALID');
   fs.writeFileSync(file+'.tmp',JSON.stringify(raw));fs.renameSync(file+'.tmp',file);completed++;
   await pause(100);
  }catch(e){failed.push({gameId:game.id,reason:String(e.message).slice(0,100)});break;} // No retry or further requests after error.
 }
 return {requests,completed,failed,status:failed.length?'PARTIAL_RECOVERY':'BOUNDED_RECOVERY_FINISHED',...flags};
}
// Report actual sparse-stat coverage without inferring unreported zeroes.
function sparseEvidence(rows){
 const stats=['Fumbles','Fumbles Lost','Fumbles Recovered','Defensive Interceptions','Interception Yards','Interception TDs','Kick Returns','Punt Returns'];
 return stats.map(stat=>{
  const observed=rows.filter(r=>Object.hasOwn(r.stats,stat)),players=new Map();
  for(const r of observed){const key=r.playerKey+'|'+r.team;players.set(key,(players.get(key)??0)+1);}
  return {stat,observedRows:observed.length,explicitZeros:observed.filter(r=>r.stats[stat]===0).length,nonzeroRows:observed.filter(r=>r.stats[stat]!==0).length,unreportedRows:rows.length-observed.length,distinctGames:new Set(observed.map(r=>r.gameId)).size,playerTeamHistoriesWithSix:[...players.values()].filter(n=>n>=6).length,missingValuesInferred:false};
 });
}
async function main(){
 const dir='.ncaaf-source-cache';
 if(!fs.existsSync(dir))throw Error('RETAINED_CACHE_REQUIRED');
 const existing=new Set(fs.readdirSync(dir).filter(f=>/^game-\d+\.json$/.test(f)).map(f=>f.slice(5,-5)));
 const before=loadNormalized({dir});
 if(before.games.length!==existing.size||existing.size<96||existing.size>TARGET)throw Error('RETAINED_CACHE_CONFLICT_OR_UNEXPECTED_SCOPE');
 console.log('NCAAF_SPARSE_STAT_EVIDENCE',JSON.stringify({games:before.games.length,stats:sparseEvidence(before.rows)}));
 const p=plan(readSchedules(dir),existing);
 const {additions,...publicPlan}=p;console.log('NCAAF_CALIBRATION_COVERAGE_PLAN',JSON.stringify(publicPlan));
 if(process.argv.includes('--collect')){
  if(process.env.NCAAF_EXPLICIT_COVERAGE_RECOVERY!=='true')throw Error('EXPLICIT_COLLECTION_REQUIRED');
  const r=await fill(dir,additions);console.log('NCAAF_CALIBRATION_RECOVERY',JSON.stringify(r));
  const after=loadNormalized({dir});
  if(after.games.length!==before.games.length+r.completed)throw Error('RETAINED_RECOVERY_CONFLICT');
  console.log('NCAAF_SPARSE_STAT_EVIDENCE',JSON.stringify({games:after.games.length,stats:sparseEvidence(after.rows)}));
  const result=audit('NCAAF',{rows:after.rows});
  console.log('NCAAF_CALIBRATION_RECOVERY_AUDIT',JSON.stringify({games:after.games.length,...result}));
 }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={plan,fill,readSchedules,sparseEvidence};
