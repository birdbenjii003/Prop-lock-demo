'use strict';
// Retrospective identity diagnostic, not snap counts, outcomes or calibration.
// Use only exact provider-declared names, team, jersey and distinct game IDs.
const fs=require('node:fs'),path=require('node:path');
const {audit:schoolAudit}=require('./prop-lock-ncaaf-school-participation.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {DATES}=require('./prop-lock-ncaaf-season-expansion.cjs'),{ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const canon=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const jersey=x=>typeof x==='string'||typeof x==='number'?(/^\d{1,2}$/.test(String(x))?Number(x):null):null;
const id=x=>typeof x==='string'&&/^\d+$/.test(x);
function names(a){
 const list=[a?.displayName,a?.fullName,a?.name];
 if(typeof a?.firstName==='string'&&typeof a?.lastName==='string')list.push(a.firstName+' '+a.lastName);
 return [...new Set(list.map(canon).filter(Boolean))];
}
function indexGame(game,raw){
 const records=new Map();
 for(const t of raw.boxscore?.players??[]){
  const team=t.team?.id;if(![game.home,game.away].includes(team))throw Error('RAW_TEAM_SCOPE');
  for(const cat of t.statistics??[])for(const row of cat.athletes??[]){
   const a=row.athlete;if(!id(a?.id))continue;
   const k=team+':'+a.id,r=records.get(k)??{id:a.id,team,names:new Set(),jerseys:new Set(),notPlayed:false,gameId:game.id,date:game.date};
   for(const n of names(a))r.names.add(n);
   const j=jersey(a.jersey);if(j!==null)r.jerseys.add(j);
   r.notPlayed||=row.didNotPlay===true;records.set(k,r);
  }
 }
 return [...records.values()];
}
function identity(p,game,records,normalized){
 const n=canon(p.name),j=jersey(p.jersey),team=p.team;
 if(!n||j===null||![game.home,game.away].includes(team))throw Error('SCHOOL_IDENTITY_INVALID');
 const same=records.filter(r=>r.gameId===game.id),own=same.filter(r=>r.team===team),other=same.filter(r=>r.team!==team);
 const exact=r=>r.names.has(n),number=r=>r.jerseys.size===1&&r.jerseys.has(j);
 const local=own.filter(exact),opponent=other.filter(r=>exact(r)&&number(r)),jerseyOnly=own.filter(number);
 const season=records.filter(r=>r.team===team&&exact(r)),ids=new Set(season.map(r=>r.id));
 const flags={opponentExactNameJersey:opponent.length>0,jerseyOnlySameGame:jerseyOnly.length>0&&!local.length,seasonNameCollision:ids.size>1};
 if(local.length>1||ids.size>1)return {...flags,status:'AMBIGUOUS_NAME_ID'};
 if(local.length===1){
  const r=local[0];
  if(r.notPlayed)return {...flags,status:'DID_NOT_PLAY_CONFLICT'};
  if(!number(r))return {...flags,status:r.jerseys.size?'SAME_GAME_JERSEY_CONFLICT':'SAME_GAME_JERSEY_MISSING'};
  if(opponent.length)return {...flags,status:'CROSS_TEAM_NAME_JERSEY_CONFLICT'};
  const row=normalized.find(x=>x.playerId===r.id&&x.team===team);
  return {...flags,status:row?(canon(row.name)===n?'SAME_GAME_NORMALIZED_EXACT':'SAME_GAME_NORMALIZED_PROVIDER_ALIAS'):'SAME_GAME_RAW_ONLY'};
 }
 if(opponent.length)return {...flags,status:'OPPONENT_MATCH_WITHHELD'};
 if(!season.length)return {...flags,status:'NO_EXACT_SEASON_NAME'};
 const evidence=season.filter(r=>r.gameId!==game.id&&!r.notPlayed&&number(r));
 const before=new Set(evidence.filter(r=>r.date<game.date).map(r=>r.gameId)),after=new Set(evidence.filter(r=>r.date>game.date).map(r=>r.gameId));
 const contradictions=season.some(r=>r.jerseys.size>0&&!number(r));
 if(contradictions)return {...flags,status:'SEASON_JERSEY_CONFLICT'};
 if(before.size>=2)return {...flags,status:'PRIOR_TWO_GAME_IDENTITY_CANDIDATE'};
 if(before.size+after.size>=2)return {...flags,status:'RETROSPECTIVE_TWO_GAME_IDENTITY_CANDIDATE'};
 if(before.size+after.size===1)return {...flags,status:'SINGLE_GAME_IDENTITY_CANDIDATE'};
 return {...flags,status:'SEASON_JERSEY_UNPROVEN'};
}
function diagnose(game,raw,normalized,source,seasonRecords){
 const baseline=schoolAudit(game,raw,normalized,source),counts={},byUnit={};
 const diagnostics={opponentExactNameJersey:0,jerseyOnlySameGame:0,seasonNameCollision:0};
 for(const p of source.participants){
  const r=identity(p,game,seasonRecords,normalized);
  counts[r.status]=(counts[r.status]??0)+1;
  const unit=p.team+':'+p.role,b=byUnit[unit]??{participants:0,statuses:{}};b.participants++;b.statuses[r.status]=(b.statuses[r.status]??0)+1;byUnit[unit]=b;
  for(const k of Object.keys(diagnostics))diagnostics[k]+=Number(r[k]);
 }
 if(Object.values(counts).reduce((a,b)=>a+b,0)!==baseline.schoolParticipants)throw Error('PARTICIPATION_COUNT_CONFLICT');
 return {baseline,counts,byUnit,diagnostics,sourceFormatting:source.sourceFormatting??null,seasonRawRecords:seasonRecords.length};
}
function run(source){
 if(!Array.isArray(source)||source.length!==2||new Set(source.map(x=>x.date)).size!==2)throw Error('TWO_SCHOOL_SAMPLES_REQUIRED');
 const results=[];
 for(const q of source){
  const year=Number(q.date.slice(0,4));if(![2024,2025].includes(year))throw Error('SAMPLE_SEASON_INVALID');
  const dir=year===2024?'.ncaaf-history-2024':'.ncaaf-source-cache',a=loadNormalized({dir,dates:year===2024?DATES:ALL});
  validateSeason(a,year);assertFiles(dir,a);if(a.games.length!==(year===2024?632:689))throw Error('LATEST_ARCHIVE_REQUIRED');
  const match=a.games.filter(g=>g.date===q.date&&Object.hasOwn(q.scores,g.home)&&Object.hasOwn(q.scores,g.away));
  if(match.length!==1)throw Error('SCHOOL_GAME_NOT_RETAINED');
  const game=match[0],records=[];let targetRaw=null;
  for(const g of a.games.filter(g=>[g.home,g.away].some(t=>[game.home,game.away].includes(t)))){
   const raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8'));
   const indexed=indexGame(g,raw).filter(r=>[game.home,game.away].includes(r.team));
   records.push(...indexed);if(g.id===game.id)targetRaw=raw;
  }
  if(!targetRaw)throw Error('TARGET_RAW_MISSING');
  results.push(diagnose(game,targetRaw,a.rows.filter(r=>r.gameId===game.id),q,records));
 }
 return {contract:'ncaaf-school-identity-v1',results,schoolRequests:2,cfbdRequests:0,oddsRequests:0,verifiedOutcomesAdded:0,completeParticipationVerified:false,calibrationVerified:false,projection_enabled:false};
}
if(require.main===module){try{const report=run(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));const old=process.argv[3]?JSON.parse(fs.readFileSync(process.argv[3],'utf8')):null;if(old){if(old.contract!==report.contract||old.results.length!==report.results.length)throw Error('IDENTITY_BASELINE_INVALID');report.comparison=report.results.map((x,i)=>{const b=old.results[i].baseline;if(b.gameId!==x.baseline.gameId||b.schoolParticipants!==x.baseline.schoolParticipants)throw Error('IDENTITY_SAMPLE_CHANGED');return {gameId:b.gameId,before:b.jerseyMatches,after:x.baseline.jerseyMatches,delta:x.baseline.jerseyMatches-b.jerseyMatches};});}const dest='.ncaaf-school-evidence/identity-v2.json';fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,JSON.stringify(report));console.log('NCAAF_SCHOOL_IDENTITY',JSON.stringify(report));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={names,indexGame,identity,diagnose};
