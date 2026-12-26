'use strict';
const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs'),{roles}=require('./prop-lock-ncaaf-utah-season-matrix-v1.cjs'),m=require('./prop-lock-ncaaf-utah-season-matrix-v1.json');
const norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'';
function nameMatch(p,r){return r.names.has(norm(p.name))||(norm(p.name)==='raycineguillory'&&p.jersey===0&&r.team===m.team&&r.id==='5196378'&&r.names.has('raycineguilloryjr'));}
function resolve(p,g,records,rows){
 const local=records.filter(r=>r.gameId===g.id&&r.team===m.team),season=records.filter(r=>r.team===m.team&&nameMatch(p,r)),same=local.filter(r=>nameMatch(p,r)),ids=new Set(season.map(r=>r.id)),exact=r=>r.jerseys.size===1&&r.jerseys.has(p.jersey);
 if(ids.size>1||same.length>1)return {status:'AMBIGUOUS_IDENTITY'};
 const r=same[0],id=r?.id??[...ids][0];
 if(r?.notPlayed)return {status:'ARCHIVE_DNP_CONFLICT'};
 if(r?.jerseys.size&&!exact(r))return {status:'SAME_GAME_JERSEY_CONFLICT'};
 const row=rows.find(x=>x.team===m.team&&x.playerId===id);
 if(r&&exact(r))return {id,status:row?'SAME_GAME_EXACT_NORMALIZED':'SAME_GAME_RAW_ONLY',alias:!r.names.has(norm(p.name))};
 if(!id)return {status:'NO_EXACT_SEASON_NAME'};
 if(local.some(x=>x.id===id&&!nameMatch(p,x)))return {status:'SAME_GAME_ID_NAME_CONFLICT'};
 if(season.some(x=>x.jerseys.size&&!exact(x)))return {status:'SEASON_JERSEY_CONFLICT'};
 const other=season.filter(x=>x.gameId!==g.id&&!x.notPlayed&&exact(x)),before=[...new Set(other.filter(x=>x.date<g.date).map(x=>x.gameId))],all=[...new Set(other.map(x=>x.gameId))];
 if(all.length<2)return {status:all.length?'SINGLE_SEASON_MATCH':'NO_EXACT_SEASON_JERSEY'};
 return {id,status:r?'STABLE_ID_MISSING_JERSEY':'STABLE_ID_NO_SAME_GAME_BOX',priorOnly:before.length>=2,evidence:before.length>=2?before:all};
}
function fixTokens(s){return s[6].map(t=>t==='Vakahali'&&['2025-08-30','2025-09-27'].includes(s[0])?'Vakalahi':t==='Johnson'&&s[0]==='2025-09-13'?'T. Johnson':t);}
function run(){
 const a=loadAll(),old=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/utah-season-matrix-v1.json','utf8')).report,matrix=JSON.parse(fs.readFileSync(process.argv[2],'utf8')).rows;
 if(old.retainedGames!==11||old.exactIdentityRows!==353||old.listedActiveRows!==691)throw Error('BASELINE_CHANGED');
 const gs=old.results.map(x=>({...archiveGame(a,x.gameId),prior:x})),records=gs.flatMap(x=>indexGame(x.g,x.raw)),proof=[],results=[],totals={},bump=(o,k)=>o[k]=(o[k]??0)+1;
 for(const {g,rows,prior} of gs){
  const index=m.games.findIndex(s=>s[1]===prior.sourceOpponent&&[0,86400000].includes(Date.parse(g.date)-Date.parse(s[0])));if(index<0)throw Error('SOURCE_INDEX');
  const s=m.games[index],role=roles(matrix,fixTokens(s),index),statuses={},active=new Map(),conflicts=[];
  for(const p of matrix){const r=resolve(p,g,records,rows);if(p.states[index]==='NOT_LISTED_PLAYING'){if(r.id&&rows.some(x=>x.team===m.team&&x.playerId===r.id&&played(x)))conflicts.push({name:p.name,id:r.id});continue;}
   bump(statuses,r.status);bump(totals,r.status);
   if(r.id){if(active.has(r.id))throw Error('DUPLICATE_ACTIVE_ID:'+g.id+':'+r.id);const x={...r,gameId:g.id,date:g.date,name:p.name,jersey:p.jersey,role:role.mapped.includes(p)?'DEFENSE_STARTER':p.states[index]==='START'?'STARTER_UNIT_UNRESOLVED':'LISTED_PARTICIPANT'};active.set(r.id,x);proof.push(x);}
  }
  const missingPositive=rows.filter(r=>r.team===m.team&&played(r)&&!active.has(r.playerId)).map(r=>({name:r.name,playerId:r.playerId,raw:records.filter(x=>x.team===m.team&&x.gameId===g.id&&x.id===r.playerId).map(x=>({names:[...x.names],jerseys:[...x.jerseys]})),matrix:matrix.filter(p=>norm(p.name)===norm(r.name)).map(p=>({name:p.name,jersey:p.jersey,state:p.states[index],status:resolve(p,g,records,rows).status}))}));
  results.push({gameId:g.id,statuses,unresolvedDefenseTokens:role.unresolved,sourceDefenseSlots:role.mapped.length,defenseStarterProofs:[...active.values()].filter(x=>x.role==='DEFENSE_STARTER').length,missingPositive,conflicts});
 }
 if(Object.values(totals).reduce((a,b)=>a+b,0)!==691)throw Error('ACTIVE_COUNT_CONFLICT');
 const stable=proof.filter(x=>x.status.startsWith('STABLE')),report={contract:'ncaaf-utah-season-identity-v2',source:m.url,baselineExact:353,listedActive:691,totals,uniqueParticipationProofs:proof.length,stablePrior:stable.filter(x=>x.priorOnly).length,stableRetrospective:stable.filter(x=>!x.priorOnly).length,aliasProofs:proof.filter(x=>x.alias).length,exactDefenseStarters:proof.filter(x=>x.role==='DEFENSE_STARTER'&&x.status==='SAME_GAME_EXACT_NORMALIZED').length,allDefenseStarterProofs:proof.filter(x=>x.role==='DEFENSE_STARTER').length,gamesWithElevenSourceDefenseSlots:results.filter(x=>x.sourceDefenseSlots===11).length,remainingPositiveActions:results.reduce((n,x)=>n+x.missingPositive.length,0),results,canonicalScopesChanged:0,verifiedOutcomesAdded:0,sourceRequests:0,paidRequests:0,projection_enabled:false,calibrationVerified:false};
 fs.writeFileSync('.ncaaf-school-evidence/utah-season-identity-v2.json',JSON.stringify({report,proof}));console.log('NCAAF_UTAH_SEASON_IDENTITY_V2',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={resolve,fixTokens};
