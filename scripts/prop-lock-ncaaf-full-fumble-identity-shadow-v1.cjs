'use strict';
// Resolve the remaining named school-gamebook identities without requesting more provider data.
// School gamebook proves listed participation; a stable archive ID only proves identity.
const norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
const base=x=>norm(x).replace(/(?:jr|sr|iii|ii|iv)$/,'');
function check(p,g,records,rows){
 const n=norm(p.name),team=p.team,j=p.jersey,local=records.filter(r=>r.gameId===g.id),sameTeam=records.filter(r=>r.team===team),exact=sameTeam.filter(r=>r.names.has(n)),ids=new Set(exact.map(r=>r.id)),number=r=>r.jerseys.size===1&&r.jerseys.has(j);
 if(local.some(r=>r.team!==team&&r.names.has(n)&&number(r)))return {status:'CROSS_TEAM_CONFLICT'};
 if(ids.size>1)return {status:'AMBIGUOUS_SEASON_ID',ids:[...ids]};
 if(!ids.size){
  // Suffix candidates are diagnostic only, never automatic aliases.
  const aliases=sameTeam.filter(r=>[...r.names].some(v=>v!==n&&base(v)===base(n))&&number(r)&&!r.notPlayed);
  return {status:aliases.length?'SUFFIX_ALIAS_REQUIRES_CORROBORATION':'NO_RETAINED_EXACT_NAME',aliasCandidates:[...new Set(aliases.map(r=>r.id))]};
 }
 const id=[...ids][0],current=local.filter(r=>r.team===team&&r.id===id);
 if(current.some(r=>r.notPlayed||!r.names.has(n)||r.jerseys.size&&!number(r)))return {status:'SAME_GAME_CONTRADICTION',id};
 if(exact.some(r=>r.jerseys.size&&!number(r)))return {status:'SEASON_JERSEY_CONFLICT',id};
 if(rows.some(r=>r.gameId===g.id&&r.team===team&&r.playerId===id))return {status:'SAME_GAME_NORMALIZED_REVIEW',id};
 const evidence=exact.filter(r=>r.gameId!==g.id&&!r.notPlayed&&number(r)&&rows.some(x=>x.gameId===r.gameId&&x.team===team&&x.playerId===id&&x.playerKey==='ncaaf:espn:'+id));
 const unique=[...new Map(evidence.map(r=>[r.gameId,{gameId:r.gameId,date:r.date}])).values()].sort((a,b)=>a.date.localeCompare(b.date));
 const before=unique.filter(r=>r.date<g.date);
 return {status:unique.length>=2?'STABLE_ID_SCHOOL_PARTICIPATION_SHADOW':unique.length?'SINGLE_MATCH_REVIEW':'INSUFFICIENT_JERSEY_EVIDENCE',id,evidence:unique,priorOnly:before.length>=2};
}
function run(){
 const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),manifest=require('./prop-lock-ncaaf-full-fumble-source-usage-v1.json');
 const old=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/full-fumble-source-usage-v1.json','utf8')).report,a=loadAll(),results=[];
 if(old.contract!=='ncaaf-full-fumble-source-usage-v1'||old.games!==2||old.sourceOnlyPositives!==0||old.results.reduce((n,r)=>n+r.withheld.length,0)!==18||old.results.reduce((n,r)=>n+r.datedJerseyCorrections.length,0)!==1)throw Error('EXPECTED_LATEST_PILOT_REQUIRED');
 for(const r of old.results){
  const year=Number(r.date.slice(0,4)),src=manifest.find(s=>s.date===r.date),teams=new Set(src.teams.map(t=>t.id));
  const records=a[year].games.filter(g=>teams.has(g.home)||teams.has(g.away)).flatMap(g=>{const x=archiveGame(a,g.id);return indexGame(x.g,x.raw).filter(x=>teams.has(x.team));});
  if(r.archiveScope==='NEW_BOUNDED_EXTENSION_NOT_FROZEN_PANEL'){
   const raw=JSON.parse(fs.readFileSync('.ncaaf-fumble-source-extensions/game-'+r.gameId+'.json','utf8')),g={id:r.gameId,date:r.date,home:src.teams[0].id,away:src.teams[1].id};records.push(...indexGame(g,raw));
  }
  for(const p of r.withheld){
   const t=src.teams.find(x=>x.id===p.team),role=t.defense.some(([n,j])=>norm(n)===norm(p.name)&&j===p.jersey)?'DEFENSE_STARTER':t.usage.some(([n,j,...v])=>norm(n)===norm(p.name)&&j===p.jersey&&v.some(x=>x>0))?'SOURCE_BALL_HANDLER':null;
   if(!role||p.reason!=='EXACT_NAME_ABSENT')throw Error('UNEXPECTED_WITHHELD_SCOPE');
   results.push({gameId:r.gameId,date:r.date,team:p.team,name:p.name,jersey:p.jersey,role,source:src.url,...check(p,{id:r.gameId,date:r.date},records,a[year].rows)});
  }
 }
 const counts={};for(const r of results)counts[r.status]=(counts[r.status]??0)+1;
 const shadow=results.filter(r=>r.status==='STABLE_ID_SCHOOL_PARTICIPATION_SHADOW');
 const report={contract:'ncaaf-full-fumble-identity-shadow-v1',baselineWithheld:18,shadowIdentityCandidates:shadow.length,priorOnlyCandidates:shadow.filter(r=>r.priorOnly).length,pending:18-shadow.length,counts,results,verifiedOutcomesAdded:0,canonicalScopesChanged:0,defensiveSnapRows:0,publicRequests:0,paidRequests:0,projection_enabled:false,calibrationVerified:false};
 fs.writeFileSync('.ncaaf-school-evidence/full-fumble-identity-shadow-v1.json',JSON.stringify(report));console.log('NCAAF_FULL_FUMBLE_IDENTITY_SHADOW_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={check};
