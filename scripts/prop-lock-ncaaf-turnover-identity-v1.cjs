'use strict';
// Offline retained play scope. No outcome, grade or projection writes.
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
function plays(raw){
 const seen=new Map(),conflicts=new Set();
 for(const p of [...(Array.isArray(raw.plays)?raw.plays:[]),...(raw.drives?.previous??[]).flatMap(d=>d.plays??[])]){
  if(typeof p.id!=='string'||!/^\d+$/.test(p.id)||typeof p.text!=='string')continue;
  const e={id:p.id,text:p.text,type:p.type?.text??''};
  if(seen.has(e.id)&&JSON.stringify(seen.get(e.id))!==JSON.stringify(e))conflicts.add(e.id);
  else seen.set(e.id,e);
 }
 return [...seen.values()].filter(p=>/\b(?:fumbl(?:e|ed|es)|intercept(?:ion|ed|s))\b/i.test(p.text+' '+p.type)).map(p=>({...p,conflict:conflicts.has(p.id)}));
}
function scope(){const a=loadAll(),q=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/school-roster-identity-probe-v2.json','utf8')),r=q.report;
 if(r.contract!=='ncaaf-school-roster-identity-probe-v2'||r.matchedReports!==102||r.failures.length||q.identityCandidates.length!==10646||r.verifiedOutcomesAdded!==0||r.projection_enabled!==false||new Set(q.results.map(x=>x.gameId)).size!==102)throw Error('VERIFIED_ROSTER_CROSSWALK_REQUIRED');
 return q.results.map(x=>{
  const {g,raw,rows}=archiveGame(a,x.gameId),ts=sourceTeamStats(raw,g);
  if(!ts)throw Error('TEAM_TOTALS_MISSING:'+g.id);
  const teams=[g.home,g.away],labels={};
  for(const c of raw.header.competitions[0].competitors)labels[c.team.id]=[c.team.abbreviation,c.team.shortDisplayName,c.team.displayName].filter(v=>typeof v==='string'&&v.length);
  const ids=q.identityCandidates.filter(v=>v.gameId===g.id);
  if(ids.some(v=>!teams.includes(v.team)||!/^\d+$/.test(String(v.playerId))))throw Error('CANDIDATE_SCOPE');
  return {gameId:g.id,date:g.date,teams,labels,ids,events:plays(raw),teamStats:ts.teams,box:rows.map(v=>({playerId:String(v.playerId),team:v.team,stats:Object.fromEntries(Object.entries(v.stats).filter(([k])=>['Fumbles','Fumbles Lost','Fumbles Recovered','Defensive Interceptions','Interception Yards','Interception TDs'].includes(k)))}))};
 });
}
if(require.main===module)try{fs.writeFileSync(process.argv[2],JSON.stringify(scope()));}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={plays};
