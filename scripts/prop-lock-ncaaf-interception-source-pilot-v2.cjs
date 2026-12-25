'use strict';
// Field-specific source pilot: manually transcribed full-game defensive INT-Yds,
// team INT-Yds-TD and scoring summary. No canonical outcome writes.
const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const manifest=require('./prop-lock-ncaaf-interception-source-pilot-v2.json');
const fields=['Defensive Interceptions','Interception Yards','Interception TDs'],norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'',count=x=>Number.isSafeInteger(x)&&x>=0;
function verify(team,s,opponentThrown,rows,ids,aliases=[]){
 const status={};const fail=reason=>({reason,status,matchedPlayers:0});
 if(!s||!Array.isArray(s.totals)||s.totals.length!==3||!Array.isArray(s.players)||!count(s.totals[0])||!Number.isSafeInteger(s.totals[1])||!count(s.totals[2])||s.totals[2]>s.totals[0]||s.totals[0]!==opponentThrown)return fail('TEAM_TOTAL_OR_SCHEMA_CONFLICT');
 if(s.players.some(p=>p.length!==5||!norm(p[0])||!count(p[1])||p[1]>99||!count(p[2])||!p[2]||!Number.isSafeInteger(p[3])||!count(p[4])||p[4]>p[2])||s.totals.some((v,i)=>s.players.reduce((a,p)=>a+p[i+2],0)!==v))return fail('SCHOOL_PLAYER_TOTAL_CONFLICT');
 const rs=rows.filter(r=>r.team===team),named=new Map(),unresolved=[];
 for(const [name,jersey,int,yd,td] of s.players){
  const alias=aliases.filter(a=>a.team===team&&a.sourceName===name&&a.jersey===jersey&&typeof a.providerName==='string'&&Array.isArray(a.urls)&&a.urls.length===2&&a.urls.every(u=>new URL(u).protocol==='https:'));
  if(alias.length>1)return fail('ALIAS_SCOPE_CONFLICT');
  const hit=ids.filter(r=>r.team===team&&(r.names.has(norm(name))||alias.length===1&&r.id===alias[0].providerId&&r.names.has(norm(alias[0].providerName)))&&r.jerseys.size===1&&r.jerseys.has(jersey)&&!r.notPlayed);
  const matches=hit.length===1?rs.filter(r=>r.playerId===hit[0].id):[];
  if(matches.length!==1||named.has(matches[0].playerKey)){unresolved.push({name,jersey,reason:'EXACT_SAME_GAME_IDENTITY_UNVERIFIED'});continue;}
  named.set(matches[0].playerKey,[int,yd,td]);
 }
 if(unresolved.length)return {...fail('SCHOOL_IDENTITY_UNRESOLVED'),unresolved};
 const positiveWitnesses=[];let conflicts=0;
 for(const r of rs){
  const v=named.get(r.playerKey)??[0,0,0];
  const comparison=fields.map((f,i)=>{const observed=Object.hasOwn(r.stats,f),state=!observed?'MISSING_NOT_ZERO':r.stats[f]===v[i]?'EXPLICIT_MATCH':'EXPLICIT_CONFLICT';(status[f]??={})[state]=(status[f]?.[state]??0)+1;if(state==='EXPLICIT_CONFLICT')conflicts++;return {stat:f,source:v[i],archive:observed?r.stats[f]:null,state};});
  if(named.has(r.playerKey))positiveWitnesses.push({playerKey:r.playerKey,name:r.name,rows:comparison});
 }
 return {reason:conflicts?'ARCHIVE_FIELD_CONFLICT':'FIELD_TOTALS_AND_IDENTITY_RECONCILED',status,matchedPlayers:named.size,positiveWitnesses,conflicts};
}
function run(){
 const a=loadAll(),out=[];if(manifest.length!==5||new Set(manifest.map(x=>x.gameId)).size!==5)throw Error('PILOT_SCOPE');
 for(const m of manifest){const {g,raw,rows}=archiveGame(a,m.gameId),ids=indexGame(g,raw),ts=sourceTeamStats(raw,g),teams=[g.home,g.away];if(g.date!==m.date||!ts||teams.some(t=>Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t)?.score)!==m.scores[t]))throw Error('GAME_SOURCE_IDENTITY_CONFLICT');for(const team of teams){const opp=teams.find(t=>t!==team);out.push({gameId:g.id,team,source:m.teams[team].totals,...verify(team,m.teams[team],ts.teams[opp]?.['Team interceptions thrown'],rows,ids,m.aliases??[])});}}
 const summary={};for(const s of out)for(const [f,states] of Object.entries(s.status))for(const [k,n] of Object.entries(states)){const q=summary[f]??={};q[k]=(q[k]??0)+n;}const report={contract:'ncaaf-interception-source-pilot-v2',games:manifest.length,teamSides:out.length,reconciledSides:out.filter(s=>s.reason==='FIELD_TOTALS_AND_IDENTITY_RECONCILED').length,matchedPositivePlayers:out.reduce((a,r)=>a+r.matchedPlayers,0),summary,results:out,explicitAliases:manifest.flatMap(m=>m.aliases??[]).length,canonicalScopesChanged:0,verifiedOutcomesAdded:0,paidRequests:0,projection_enabled:false,calibrationVerified:false,limitations:['Positive names/counts/yards from complete official defensive tables, TD from team and scoring summary. Missing archive values do not establish participation or zero.','Five previously selected recovery games, not representative historical sample; no source expansion authorization or production grading.']};
 fs.writeFileSync('.ncaaf-school-evidence/interception-source-pilot-v2.json',JSON.stringify(report));console.log('NCAAF_INTERCEPTION_SOURCE_PILOT_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={verify};
