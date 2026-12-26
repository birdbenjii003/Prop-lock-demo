'use strict';
// Source-side explicit fumbles and complete recovery event inventory; no outcome promotion.
const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs'),manifest=require('./prop-lock-ncaaf-full-fumble-source-usage-v1.json');
const fields=['Fumbles','Fumbles Lost','Fumbles Recovered','Defensive Interceptions','Interception Yards','Interception TDs'],units=['Passing Attempts','Carries','Receptions','Kick Returns','Punt Returns'],norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'',count=x=>Number.isSafeInteger(x)&&x>=0,k=(t,n,j)=>JSON.stringify([t,norm(n),j]);
function validateSource(s){
 const teams=new Set(s.teams.map(t=>t.id)),f=new Map(),e=new Map(),rec=new Map(),own=new Map(),opp=new Map(),ints=new Map();
 if(teams.size!==2||new Set(s.events.map(x=>x[0])).size!==s.events.length)throw Error('SOURCE_SCOPE');
 for(const [t,n,j,a,b] of s.fumblePlayers){if(!teams.has(t)||!norm(n)||!count(j)||!count(a)||a===0||!count(b)||b>a||f.has(k(t,n,j)))throw Error('FUMBLE_LIST');f.set(k(t,n,j),[a,b]);}
 for(const [event,t,n,j,u,v,w,kind] of s.events){
  if(!teams.has(t)||!teams.has(u)||!norm(n)||!norm(v)||!count(j)||!count(w)||!['FUMBLE','MUFFED_PUNT'].includes(kind))throw Error('EVENT_SCHEMA');
  const key=k(t,n,j),rk=k(u,v,w),a=e.get(key)??[0,0];a[0]++;a[1]+=Number(t!==u);e.set(key,a);rec.set(rk,(rec.get(rk)??0)+1);const m=t===u?own:opp;m.set(rk,(m.get(rk)??0)+1);
 }
 if(f.size!==e.size||[...f].some(([x,v])=>JSON.stringify(e.get(x))!==JSON.stringify(v)))throw Error('EVENT_VS_INDIVIDUAL_FUMBLE_CONFLICT');
 for(const [t,n,j,a,y,td] of s.interceptors){if(!teams.has(t)||!count(j)||!count(a)||!a||!Number.isSafeInteger(y)||!count(td)||td>a||ints.has(k(t,n,j)))throw Error('INT_SCHEMA');ints.set(k(t,n,j),[a,y,td]);}
 for(const t of s.teams){const a=[...f].filter(([x])=>JSON.parse(x)[0]===t.id).map(x=>x[1]);if(t.fumbles.some((x,i)=>x!==a.reduce((n,v)=>n+v[i],0)))throw Error('FUMBLE_TEAM_TOTAL_CONFLICT');
  const ret=[...ints].filter(([x])=>JSON.parse(x)[0]===t.id).map(x=>x[1]);if(s.ints[t.id].some((x,i)=>x!==ret.reduce((n,v)=>n+v[i],0)))throw Error('INT_TOTAL_CONFLICT');
  if(t.defense.length!==11||new Set(t.defense.map(x=>k(t.id,...x))).size!==11)throw Error('DEFENSE_STARTER_SCOPE');
  if(t.usage.some(x=>x.length!==7||x.slice(2).some(n=>!count(n)))||t.usageTotals.some((v,i)=>v!==t.usage.reduce((n,x)=>n+x[i+2],0)))throw Error('USAGE_SOURCE_TOTAL_CONFLICT:'+t.id);
 }
 return {f,rec,own,opp,ints};
}
// Game-specific jersey crosswalk: archived preseason number 51, independently verified game-day number 1.
const jerseyCrosswalk={gameId:'401628562',date:'2024-11-29',team:'158',name:'Vincent Shavers Jr.',playerId:'5127041',archiveJersey:51,schoolJersey:1,earlierRoster:'https://storage.googleapis.com/huskers-com-prod/2024/09/02/rtqmKtOMlr8m9UxjjfmZls7fvhCHjzbXyipSxMG5.pdf',gameDayRoster:'https://storage.googleapis.com/hawkeyesports-com/2024/11/10c7c726-2024-iowa-vs.-nebraska-flip-card.pdf'};
function datedJerseyMatch(g,records,rows,t,n,j){const q=jerseyCrosswalk;if(g.id!==q.gameId||g.date!==q.date||t!==q.team||norm(n)!==norm(q.name)||j!==q.schoolJersey)return null;
 const hits=records.filter(r=>r.team===t&&r.names.has(norm(n)));if(hits.length!==1||hits[0].id!==q.playerId||hits[0].notPlayed||hits[0].jerseys.size!==1||!hits[0].jerseys.has(q.archiveJersey))return null;
 return rows.find(r=>r.team===t&&r.playerId===q.playerId)??null;}
function resolve(records,rows,t,n,j){const hits=records.filter(r=>r.team===t&&r.names.has(norm(n))&&r.jerseys.size===1&&r.jerseys.has(j)&&!r.notPlayed);return hits.length===1?rows.find(r=>r.team===t&&r.playerId===hits[0].id)??null:null;}
function recoveryScopeDifference(stat,archive,school,own,opponent){return stat==='Fumbles Recovered'&&count(own)&&own>0&&count(opponent)&&school===own+opponent&&archive===opponent;}
function audit(s,g,raw,rows){
 const src=validateSource(s),records=indexGame(g,raw),ts=sourceTeamStats(raw,g);if(!ts)throw Error('ARCHIVE_TEAM_STATS');
 const proofs=[],usage=[],withheld=[],conflicts=[],sourceConflicts=[],scopeDifferences=[],sourceOnlyPositives=[],datedJerseyCorrections=[],map=new Map(),candidate=new Map(),seen=new Set(),def=new Set();
 const insert=(t,n,j)=>{const x=k(t,n,j);if(!candidate.has(x))candidate.set(x,[t,n,j]);};
 for(const t of s.teams){for(const [n,j] of t.defense){insert(t.id,n,j);def.add(k(t.id,n,j));}for(const [n,j,...v] of t.usage)if(j!==null&&v.some(x=>x>0))insert(t.id,n,j);}
 for(const [x] of [...src.f,...src.rec,...src.ints]){const t=JSON.parse(x)[0];const p=[...s.fumblePlayers.map(v=>v.slice(0,3)),...s.events.map(v=>v.slice(4,7)),...s.interceptors.map(v=>v.slice(0,3))].find(v=>k(...v)===x);if(!p)throw Error('SOURCE_POSITIVE_NAME');insert(...p);}
 for(const [x,[t,n,j]] of candidate){const exact=resolve(records,rows,t,n,j),r=exact??datedJerseyMatch(g,records,rows,t,n,j);if(r&&!exact)datedJerseyCorrections.push({...jerseyCrosswalk,playerKey:r.playerKey});if(!r){const matches=records.filter(q=>q.team===t&&q.names.has(norm(n)));withheld.push({team:t,name:n,jersey:j,reason:matches.length===0?'EXACT_NAME_ABSENT':matches.length>1?'NAME_AMBIGUOUS':matches[0].notPlayed?'DID_NOT_PLAY_CONFLICT':!matches[0].jerseys.has(j)||matches[0].jerseys.size!==1?'JERSEY_MISSING_OR_CONFLICT':'RAW_ONLY_NO_NORMALIZED_ROW',rawIdentityCandidates:matches.map(q=>({id:q.id,jerseys:[...q.jerseys],notPlayed:q.notPlayed}))});continue;}const id=t+'|'+r.playerKey;if(seen.has(id))throw Error('DUPLICATE_IDENTITY');seen.add(id);map.set(x,r);}
 for(const T of s.teams){const t=T.id,o=s.teams.find(x=>x.id!==t).id,rs=rows.filter(r=>r.team===t),team=ts.teams[t],other=ts.teams[o];
  if(T.fumbles[1]!==team['Team fumbles lost']||s.ints[t][0]!==other['Team interceptions thrown'])throw Error('TEAM_SOURCE_CONFLICT:'+t);
  const vals=[src.f,src.f,src.rec,src.ints,src.ints,src.ints],idx=[0,1,null,0,1,2];
  const fieldState={};
  for(const [i,stat] of fields.entries()){const positives=[...vals[i]].filter(([x,v])=>JSON.parse(x)[0]===t&&(idx[i]===null?v:v[idx[i]])!==0);
   const unresolved=positives.filter(([x])=>!map.has(x));
   for(const [x,v] of unresolved){const [team,name,jersey]=candidate.get(x);sourceOnlyPositives.push({gameId:g.id,team,name,jersey,stat,value:idx[i]===null?v:v[idx[i]],source:s.url,identityStatus:'WITHHELD_NO_VERIFIED_NORMALIZED_ID'});}
   const pv=new Map(positives.filter(([x])=>map.has(x)).map(([x,v])=>[map.get(x).playerKey,idx[i]===null?v:v[idx[i]]]));
   const byKey=new Map([...map].filter(([x,r])=>r.team===t).map(([x,r])=>[r.playerKey,x]));
   const bad=[];
   for(const r of rs.filter(r=>Object.hasOwn(r.stats,stat)&&r.stats[stat]!== (pv.get(r.playerKey)??0))){
    const x=byKey.get(r.playerKey),archive=r.stats[stat],school=pv.get(r.playerKey)??0,own=src.own.get(x)??0,opponent=src.opp.get(x)??0;
    if(recoveryScopeDifference(stat,archive,school,own,opponent)){scopeDifferences.push({team:t,playerKey:r.playerKey,name:r.name,stat,archive,school,own,opponent,reason:'ARCHIVE_MATCHES_OPPONENT_ONLY_IN_THIS_GAME'});continue;}
    // Do not infer a negative when a named source positive is still unresolved.
    if(unresolved.length&&!pv.has(r.playerKey))continue;
    bad.push(r);conflicts.push({team:t,playerKey:r.playerKey,name:r.name,stat,archive,school});
   }
   if(bad.length){fieldState[stat]='ARCHIVE_EXPLICIT_CONFLICT';continue;}
   const hasScopeDifference=scopeDifferences.some(x=>x.team===t&&x.stat===stat);
   fieldState[stat]=unresolved.length?'PARTIAL_POSITIVES_ONLY_IDENTITY_UNRESOLVED':hasScopeDifference?'RECONCILED_SCHOOL_FULL_RECOVERY_ARCHIVE_DIFFERENT_SCOPE':'RECONCILED';
   for(const [x,r] of map)if(r.team===t&&(!unresolved.length||pv.has(r.playerKey))){const v=pv.get(r.playerKey)??0;proofs.push({gameId:g.id,date:g.date,team:t,playerKey:r.playerKey,stat,value:v,source:s.url,evidence:stat==='Fumbles Recovered'?'EXHAUSTIVE_OWN_AND_OPPONENT_EVENTS':i<2?'INDIVIDUAL_FUMBLE_LIST_AND_EVENTS':'SCHOOL_RETURN_TOTAL_AND_SCORING',role:def.has(x)?'DEFENSE_STARTER':'SOURCE_ACTIVE',ownRecoveries:stat==='Fumbles Recovered'?src.own.get(x)??0:null,opponentRecoveries:stat==='Fumbles Recovered'?src.opp.get(x)??0:null,fieldCoverage:unresolved.length?'POSITIVE_ONLY':'COMPLETE_SOURCE_FIELD',archiveScopeDifference:scopeDifferences.some(d=>d.team===t&&d.stat===stat&&d.playerKey===r.playerKey)});}

  }
  const rawTotals=[team['Team passing attempts'],team['Team rushing attempts'],team['Team completions']];
  const teamUsage=rawTotals.every((n,i)=>n===T.usageTotals[i]);if(!teamUsage)sourceConflicts.push({team:t,reason:'USAGE_TEAM_TOTAL_CONFLICT',archive:rawTotals,school:T.usageTotals.slice(0,3)});
  for(const [n,j,...v] of T.usage){if(j===null||!v.some(x=>x>0))continue;const r=map.get(k(t,n,j));if(!r||!teamUsage)continue;
   const mismatch=units.filter((u,i)=>Object.hasOwn(r.stats,u)&&r.stats[u]!==v[i]);if(mismatch.length){sourceConflicts.push({team:t,playerKey:r.playerKey,reason:'USAGE_FIELD_CONFLICT',fields:mismatch.map(u=>({stat:u,school:v[units.indexOf(u)],archive:r.stats[u]}))});continue;}
   usage.push({gameId:g.id,date:g.date,team:t,playerKey:r.playerKey,unit:'OBSERVED_BALL_HANDLING_ACTIONS',volume:v.reduce((n,a)=>n+a,0),components:Object.fromEntries(units.map((u,i)=>[u,v[i]])),source:s.url,explicitArchiveComponents:units.filter(u=>Object.hasOwn(r.stats,u)).length});
  }
  sourceConflicts.push({team:t,fieldState,teamUsage});
 }
 return {proofs,usage,withheld,conflicts,sourceConflicts,scopeDifferences,sourceOnlyPositives,datedJerseyCorrections};
}
function usageCases(proofs,usage){const u=new Map(usage.map(x=>[JSON.stringify([x.gameId,x.team,x.playerKey]),x])),groups=new Map(),out=[];
 for(const p of proofs){if(!['Fumbles','Fumbles Lost'].includes(p.stat)||p.fieldCoverage==='POSITIVE_ONLY')continue;const x=u.get(JSON.stringify([p.gameId,p.team,p.playerKey]));if(!x||x.volume<=0)continue;const k=JSON.stringify([p.team,p.playerKey,p.stat]),a=groups.get(k)??[];a.push({...p,volume:x.volume});groups.set(k,a);}
 for(const a of groups.values()){a.sort((x,y)=>x.date.localeCompare(y.date));for(let i=5;i<a.length;i++){const h=a.slice(i-5,i),p=a[i];if(new Set(h.map(x=>x.date)).size!==5||h.at(-1).date>=p.date||Date.parse(p.date)-Date.parse(h[0].date)>45*86400000)continue;out.push({stat:p.stat,game:p.gameId,playerKey:p.playerKey,actual:p.value,baseline:h.reduce((n,x)=>n+x.value,0)/5,usage:h.reduce((n,x)=>n+x.value,0)/h.reduce((n,x)=>n+x.volume,0)*h.slice(-3).reduce((n,x)=>n+x.volume,0)/3,priorThrough:h.at(-1).date});}}
 return out;
}
const {schedule,inspect}=require('./ncaaf-source-foundation.cjs'),{getJson}=require('./prop-lock-ncaaf-season-expansion.cjs'),{normalize}=require('./ncaaf-stat-foundation.cjs');
const base='https://site.api.espn.com/apis/site/v2/sports/football/college-football/';
function selectExact(s,games){const ids=s.teams.map(t=>t.id);return games.filter(g=>g.date===s.date&&ids.includes(g.home)&&ids.includes(g.away));}
async function getGame(a,s,fetcher=fetch){
 const hits=selectExact(s,a[s.year].games);
 if(hits.length>1)throw Error('SOURCE_GAME_IDENTITY_AMBIGUOUS:'+s.date);
 if(hits.length===1)return {...archiveGame(a,hits[0].id),publicRequests:0,archiveScope:'RETAINED'};
 const dir='.ncaaf-fumble-source-extensions',path=require('node:path');fs.mkdirSync(dir,{recursive:true});let requests=0;
 const scoreFile=path.join(a[s.year].dir,'scoreboard-'+s.date+'.json');
 const cachedScore=path.join(dir,'scoreboard-'+s.date+'.json');
 let rawScore;
 if(fs.existsSync(scoreFile))rawScore=JSON.parse(fs.readFileSync(scoreFile,'utf8'));
 else if(fs.existsSync(cachedScore))rawScore=JSON.parse(fs.readFileSync(cachedScore,'utf8'));
 else{rawScore=await getJson(base+'scoreboard?groups=80&limit=100&dates='+s.date.replaceAll('-',''),fetcher);requests++;}
 const sc=schedule(rawScore,{asOf:s.date});if(sc.status!=='BOUNDED_SCHEDULE')throw Error('EXTENSION_SCOREBOARD_INVALID');
 const game=selectExact(s,sc.games);if(game.length!==1)throw Error('EXTENSION_EVENT_NOT_UNIQUE:'+s.date);
 const g=game[0],file=path.join(dir,'game-'+g.id+'.json');
 let raw;
 if(fs.existsSync(file))raw=JSON.parse(fs.readFileSync(file,'utf8'));
 else{raw=await getJson(base+'summary?event='+g.id,fetcher);requests++;}
 if(inspect(raw,g).status!=='SOURCE_BOX_IDENTITY_VERIFIED')throw Error('EXTENSION_BOX_IDENTITY');
 const box=normalize(raw,g);if(box.status!=='NORMALIZED_OBSERVED_STATS'||new Set(box.rows.map(r=>r.team)).size!==2)throw Error('EXTENSION_NORMALIZATION');
 fs.writeFileSync(cachedScore,JSON.stringify(rawScore));fs.writeFileSync(file,JSON.stringify(raw));
 return {g,raw,rows:box.rows,publicRequests:requests,archiveScope:'NEW_BOUNDED_EXTENSION_NOT_FROZEN_PANEL'};
}
async function run(){
 const a=loadAll(),panel=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/interception-identity-panel-v1.json','utf8')),prior=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/utah-outcome-evidence-v1.json','utf8'));
 if(manifest.length!==2||prior.report.games!==11||panel.panels.length!==2)throw Error('PILOT_SCOPE');
 const proofs=[],usage=[],results=[];for(const s of manifest){
  const {g,raw,rows,publicRequests,archiveScope}=await getGame(a,s),scores=raw.header.competitions[0].competitors;if(s.teams.some(t=>Number(scores.find(x=>x.team.id===t.id)?.score)!==t.score))throw Error('SOURCE_SCORE_CONFLICT');
  const panelSides=s.teams.filter(t=>panel.panels.find(x=>x.year===s.year).teams.some(x=>x.team===t.id&&x.gameIds.includes(g.id))).map(t=>t.id);
  const r=audit(s,g,raw,rows);proofs.push(...r.proofs);usage.push(...r.usage);results.push({gameId:g.id,date:g.date,publicRequests,archiveScope,panelSides,source:s.url,events:s.events.length,ownRecoveries:s.events.filter(x=>x[1]===x[4]).length,opponentRecoveries:s.events.filter(x=>x[1]!==x[4]).length,withheld:r.withheld,conflicts:r.conflicts,scopeDifferences:r.scopeDifferences,datedJerseyCorrections:r.datedJerseyCorrections,sourceOnlyPositives:r.sourceOnlyPositives,sourceConflicts:r.sourceConflicts,proofRows:r.proofs.length,verifiedUsageRows:r.usage.length});
 }
 const cases=usageCases(proofs,usage),summary=fields.map(stat=>({stat,byYear:[2024,2025].map(year=>{const p=proofs.filter(x=>x.stat===stat&&x.date.startsWith(''+year));return {year,sourceRows:p.length,positiveRows:p.filter(x=>x.value!==0).length,panelRows:p.filter(x=>results.find(r=>r.gameId===x.gameId)?.panelSides.includes(x.team)).length,usagePairedObservations:['Fumbles','Fumbles Lost'].includes(stat)?p.filter(x=>usage.some(u=>u.gameId===x.gameId&&u.playerKey===x.playerKey&&u.team===x.team)).length:0};})}));
 const report={contract:'ncaaf-full-fumble-source-usage-v1',games:results.length,sourceTeamSides:4,results,summary,verifiedBallHandlingRows:usage.length,usageCases:cases.length,recoveryScopeDifferences:results.reduce((n,x)=>n+x.scopeDifferences.length,0),sourceOnlyPositives:results.reduce((n,x)=>n+x.sourceOnlyPositives.length,0),defensiveSnapRows:0,defensiveSnapBlocker:'NO_VERIFIED_PLAYER_GAME_DEFENSIVE_SNAP_COUNTS_IN_FREE_SOURCES',publicRequests:results.reduce((n,x)=>n+x.publicRequests,0),canonicalScopesChanged:0,verifiedOutcomesAdded:0,paidRequests:0,projection_enabled:false,calibrationVerified:false,limitations:['Source fumble list and all eight independently named events; muffed punts included when officially charged. Own/opponent recovery counts are kept separate.','Ball-handling counts are actual recorded attempts/carries/receptions/returns, not all snaps, and sacks are not double-counted. Defensive snap usage remains missing.','This is a two-game field pilot across 2024 and 2025, not representative validation on its own. No prospective calibration or scope promotion.']};
 fs.writeFileSync('.ncaaf-school-evidence/full-fumble-source-usage-v1.json',JSON.stringify({report,proofs,usage,cases}));console.log('NCAAF_FULL_FUMBLE_SOURCE_USAGE_V1',JSON.stringify(report));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});module.exports={validateSource,usageCases,selectExact,recoveryScopeDifference,datedJerseyMatch};
