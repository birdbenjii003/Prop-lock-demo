'use strict';
// Compare published school participants with the historical normalized archive.
// A name match is not a provider ID match; neither is a snap count or zero.
const fs=require('node:fs'),path=require('node:path');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {DATES}=require('./prop-lock-ncaaf-season-expansion.cjs'),{ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const canon=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const rare=['Fumbles','Fumbles Lost','Fumbles Recovered','Defensive Interceptions','Interception Yards','Interception TDs'];
function audit(game,raw,rows,source){
 const teams=[game.home,game.away];
 if(source.date!==game.date||Object.keys(source.scores).length!==2||teams.some(t=>!Object.hasOwn(source.scores,t)))throw Error('SCHOOL_GAME_SCOPE_CONFLICT');
 const scores=raw.header.competitions[0].competitors;
 for(const t of teams){const q=scores.find(x=>x.team.id===t);if(!q||!Number.isSafeInteger(source.scores[t])||Number(q.score)!==source.scores[t])throw Error('SCHOOL_SCORE_CONFLICT');}
 const players=new Map(),jerseys=new Map();
 for(const r of rows){if(r.gameId!==game.id||r.completed!==true||!teams.includes(r.team))throw Error('ARCHIVE_ROW_SCOPE_CONFLICT');const k=r.team+':'+canon(r.name),a=players.get(k)??[];a.push(r);players.set(k,a);}
 for(const t of raw.boxscore.players??[])for(const g of t.statistics??[])for(const a of g.athletes??[]){
  const n=a.athlete?.jersey;if(n!==undefined&&/^\d{1,2}$/.test(String(n))){const k=t.team.id+':'+a.athlete.id,s=jerseys.get(k)??new Set();s.add(Number(n));jerseys.set(k,s);}
 }
 const out={gameId:game.id,date:game.date,schoolParticipants:source.participants.length,nameTeamMatches:0,jerseyMatches:0,jerseyConflicts:0,jerseyUnavailable:0,missingOrAmbiguous:0,starters:{offense:0,defense:0},matchedRareMissing:Object.fromEntries(rare.map(k=>[k,0])),archiveRows:rows.length,archiveRowsNotListed:0};
 const listed=new Set(),matched=new Set(),units=new Map();
 for(const p of source.participants){
  if(!teams.includes(p.team)||!canon(p.name)||!/^\d{1,2}$/.test(p.jersey)||!['offense','defense','substitute'].includes(p.role))throw Error('PARTICIPANT_SCOPE_CONFLICT');
  const k=p.team+':'+canon(p.name);if(listed.has(k))throw Error('DUPLICATE_PARTICIPANT');listed.add(k);
  if(p.role!=='substitute'){out.starters[p.role]++;const unit=p.team+':'+p.role;units.set(unit,(units.get(unit)??0)+1);}
  const a=players.get(k)??[];if(a.length!==1){out.missingOrAmbiguous++;continue;}
  out.nameTeamMatches++;const r=a[0],j=jerseys.get(r.team+':'+r.playerId);
  if(!j||!j.size){out.jerseyUnavailable++;continue;}
  if(j.size!==1||!j.has(Number(p.jersey))){out.jerseyConflicts++;continue;}
  out.jerseyMatches++;matched.add(r.playerId);
  for(const stat of rare)if(!Object.hasOwn(r.stats,stat))out.matchedRareMissing[stat]++;
 }
 if(units.size!==4||[...units.values()].some(n=>n<1||n>11))throw Error('STARTER_COVERAGE_CONFLICT');
 out.starterSlotsMissing=44-out.starters.offense-out.starters.defense;
 out.archiveRowsNotListed=rows.filter(r=>!listed.has(r.team+':'+canon(r.name))).length;
 return out;
}
function run(source){
 if(!Array.isArray(source)||source.length!==2||new Set(source.map(x=>x.date)).size!==2)throw Error('TWO_SCHOOL_SAMPLES_REQUIRED');
 const results=[];
 for(const q of source){
  const year=Number(q.date.slice(0,4)),dir=year===2024?'.ncaaf-history-2024':'.ncaaf-source-cache';if(![2024,2025].includes(year))throw Error('SAMPLE_SEASON_INVALID');
  const a=loadNormalized({dir,dates:year===2024?DATES:ALL});validateSeason(a,year);assertFiles(dir,a);if(a.games.length!==(year===2024?632:689))throw Error('LATEST_ARCHIVE_REQUIRED');
  const g=a.games.filter(g=>g.date===q.date&&Object.hasOwn(q.scores,g.home)&&Object.hasOwn(q.scores,g.away));
  if(g.length!==1)throw Error('SCHOOL_GAME_NOT_RETAINED');
  results.push(audit(g[0],JSON.parse(fs.readFileSync(path.join(dir,'game-'+g[0].id+'.json'),'utf8')),a.rows.filter(r=>r.gameId===g[0].id),q));
 }
 return {contract:'ncaaf-school-participation-v1',results,schoolRequests:2,cfbdRequests:0,oddsRequests:0,completeParticipationVerified:false,snapCountsVerified:false,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false};
}
if(require.main===module){try{const report=run(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));console.log('NCAAF_SCHOOL_PARTICIPATION',JSON.stringify(report));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={audit};
