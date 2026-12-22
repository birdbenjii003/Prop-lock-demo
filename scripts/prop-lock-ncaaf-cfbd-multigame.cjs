'use strict';
// Fixed small development sample: 1 original plus 3 new final games.
// No raw external responses, names, keys or inferred outcomes retained.
const fs=require('node:fs'),path=require('node:path');
const {gameIdentity,playIndex,playMatch,getCfbd,auditPlayRows,boxAudit}=require('./prop-lock-ncaaf-cfbd-identity.cjs');
const {validateSeason}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {DATES}=require('./prop-lock-ncaaf-season-expansion.cjs'),{ALL}=require('./prop-lock-ncaaf-kick-opening-week.cjs');
const {assertFiles}=require('./prop-lock-ncaaf-return-recovery.cjs');
const ORIGINAL='401752815',MAX_GAMES=4,MAX_REQUESTS=12;
const label=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
function eligible(archive){
 const flags=new Map();
 for(const r of archive.rows){
  const f=flags.get(r.gameId)??{f:false,i:false};
  f.f||=r.stats.Fumbles>0||r.stats['Fumbles Recovered']>0;f.i||=r.stats['Defensive Interceptions']>0;flags.set(r.gameId,f);
 }
 return archive.games.filter(g=>g.status==='FINAL'&&flags.get(g.id)?.f&&flags.get(g.id)?.i).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
function selection(prior,current){
 const p=eligible(prior),c=eligible(current),original=c.find(g=>g.id===ORIGINAL);
 if(!original||p.length<2||c.length<2)throw Error('MULTIGAME_SAMPLE_UNAVAILABLE');
 const first=p[0],last=[...p].reverse().find(g=>g.id!==first.id&&g.date!==first.date&&![g.home,g.away].some(t=>[first.home,first.away].includes(t)));
 const next=[...c].reverse().find(g=>g.id!==original.id&&g.date!==original.date&&![g.home,g.away].some(t=>[original.home,original.away].includes(t)));
 if(!last||!next)throw Error('DIVERSE_SAMPLE_UNAVAILABLE');
 return [{year:2025,game:original},{year:2024,game:first},{year:2024,game:last},{year:2025,game:next}];
}
function diagnose(rows,identity,normalized,raw){
 const players=new Map(normalized.map(r=>[String(r.playerId),r])),box=new Map(),plays=playIndex(raw),teams=new Map([[label(identity.homeLabel),identity.home],[label(identity.awayLabel),identity.away]]);
 for(const t of raw.boxscore?.players??[])for(const group of t.statistics??[])for(const a of group.athletes??[]){
  const id=String(a.athlete?.id??'');if(id){const candidates=box.get(id)??[];candidates.push({team:t.team?.id,name:a.athlete?.displayName??a.athlete?.fullName,didNotPlay:a.didNotPlay===true});box.set(id,candidates);}
 }
 const result={allAssociations:rows.length,exactAllPlayerPlay:0,uniqueMatchedPlayers:new Set(),rareMismatchReasons:{},rareNameCandidatesDifferentId:0,rareRawBoxIdButUnnormalized:0,rareDuplicateAssociations:0,explicitParticipationVerified:false};
 const seen=new Set();
 for(const r of rows){
  const team=teams.get(label(r.team)),opp=teams.get(label(r.opponent)),p=players.get(String(r.athleteId)),matchingName=!!p&&!!label(p.name)&&label(p.name)===label(r.athleteName),rare=/fumbl|intercept/i.test(r.statType??'');
  const key=JSON.stringify([r.athleteId,r.playId,r.statType]);if(seen.has(key)){if(rare)result.rareDuplicateAssociations++;continue;}seen.add(key);
  const participant=p&&p.team===team&&p.opponent===opp&&team!==opp&&matchingName;
  if(participant&&Number.isFinite(r.stat)&&playMatch(plays.get(String(r.playId)),r)){result.exactAllPlayerPlay++;result.uniqueMatchedPlayers.add(String(r.athleteId));}
  if(!rare||participant)continue;
  const why=!team||!opp||team===opp?'TEAM_LABEL_MISMATCH':!p?'PLAYER_ID_ABSENT_FROM_NORMALIZED_BOX':p.team!==team||p.opponent!==opp?'PLAYER_TEAM_MISMATCH':'PLAYER_NAME_MISMATCH';
  result.rareMismatchReasons[why]=(result.rareMismatchReasons[why]??0)+1;
  if(!p&&box.has(String(r.athleteId)))result.rareRawBoxIdButUnnormalized++;
  if(!p&&team&&normalized.filter(a=>a.team===team&&label(a.name)&&label(a.name)===label(r.athleteName)).length===1)result.rareNameCandidatesDifferentId++;
 }
 return {...result,uniqueMatchedPlayers:result.uniqueMatchedPlayers.size};
}
async function run({key,fetcher=fetch,output='.ncaaf-cfbd-validation/multigame-v1.json'}={}){
 if(typeof key!=='string'||!key.trim())throw Error('CFBD_SECRET_REQUIRED');
 const dirs={2024:'.ncaaf-history-2024',2025:'.ncaaf-source-cache'},prior=loadNormalized({dir:dirs[2024],dates:DATES}),current=loadNormalized({dir:dirs[2025],dates:ALL});
 validateSeason(prior,2024);validateSeason(current,2025);assertFiles(dirs[2024],prior);assertFiles(dirs[2025],current);
 if(prior.games.length!==632||current.games.length!==689)throw Error('LATEST_ARCHIVES_REQUIRED');
 const sample=selection(prior,current),results=[];let requests=0;
 if(sample.length!==MAX_GAMES)throw Error('SAMPLE_SCOPE_MISMATCH');
 const call=async(endpoint,param,id)=>{if(requests>=MAX_REQUESTS)throw Error('CFBD_REQUEST_BUDGET_EXCEEDED');requests++;return getCfbd(endpoint,param,id,key,fetcher);};
 for(const {year,game} of sample){
  const normalized=(year===2024?prior:current).rows.filter(r=>r.gameId===game.id),raw=JSON.parse(fs.readFileSync(path.join(dirs[year],'game-'+game.id+'.json'),'utf8'));
  const identity=gameIdentity(game,raw,await call('/games','id',game.id));
  const rows=await call('/plays/stats','gameId',game.id),associations=auditPlayRows(rows,identity,normalized,raw),diagnostic=diagnose(rows,identity,normalized,raw);
  const box=boxAudit(await call('/games/players','id',game.id),identity,normalized);
  results.push({gameId:game.id,year,gameIdentityVerified:true,associations,diagnostic,box});
 }
 const total=fn=>results.reduce((s,r)=>s+fn(r),0);
 const report={contract:'ncaaf-cfbd-multigame-v1',games:results.length,requests,oddsRequests:0,aggregates:{rareRows:total(x=>x.associations.rareRows),rareExactPlayer:total(x=>x.associations.rareExactPlayer),rareExactPlay:total(x=>x.associations.rareExactPlay),rareFullMatch:total(x=>x.associations.rareFullMatch),explicitBoxPairs:total(x=>x.box.explicitPairs),matchingBoxValues:total(x=>x.box.matchedValues),conflictingBoxValues:total(x=>x.box.conflictingValues),allAssociations:total(x=>x.diagnostic.allAssociations),exactAllPlayerPlay:total(x=>x.diagnostic.exactAllPlayerPlay)},results,sourceIndependent:false,completeParticipationVerified:false,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,developmentOnly:true,selectionBias:'Games selected for known positive rare-event coverage, not independent random evaluation.'};
 fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output+'.tmp',JSON.stringify(report));fs.renameSync(output+'.tmp',output);
 return report;
}
if(require.main===module){if(process.env.CFBD_EXPLICIT_MULTIGAME!=='true'){console.error('EXPLICIT_MULTIGAME_APPROVAL_REQUIRED');process.exitCode=1;}else run({key:process.env.CFBD_API_KEY}).then(a=>console.log('NCAAF_CFBD_MULTIGAME',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={eligible,selection,diagnose,run};
