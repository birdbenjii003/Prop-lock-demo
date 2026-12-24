'use strict';
// Team-budget conservation diagnostic. Shadow evidence only; no writes to source rows.
const fs=require('node:fs'),path=require('node:path');
const {loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const stats=['Fumbles','Fumbles Lost','Fumbles Recovered','Interception TDs'];
const count=x=>Number.isSafeInteger(x)&&x>=0;
const key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
const own=(r,s)=>Object.hasOwn(r.stats,s);
const action=['Passing Attempts','Carries','Receptions','Kick Returns','Punt Returns','Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive Interceptions','Defensive TDs','Field Goal Attempts','Extra Point Attempts','Punts'];
function played(r){return r.completed===true&&action.some(s=>Number.isFinite(r.stats[s])&&r.stats[s]>0);}
function reconciled(rows,stat,budget){
 if(!count(budget)||rows.some(r=>own(r,stat)&&!count(r.stats[stat])))return null;
 const sum=rows.reduce((n,r)=>n+(own(r,stat)?r.stats[stat]:0),0);
 return sum===budget?{sum,budget}:null;
}
function explicitTeamTotal(raw,team,name){
 const ts=raw.boxscore?.teams?.filter(t=>t.team?.id===team);
 if(ts?.length!==1||!Array.isArray(ts[0].statistics))return null;
 const a=ts[0].statistics.filter(t=>t.name===name);
 return a.length===1&&/^\d+$/.test(String(a[0].displayValue))&&count(Number(a[0].displayValue))?Number(a[0].displayValue):null;
}
function auditGame(g,raw,rows,teams){
 const results=[],schema={};
 for(const t of [g.home,g.away]){
  const rs=rows.filter(r=>r.team===t),ts=teams[t],rawTeam=raw.boxscore.teams.find(x=>x.team.id===t);
  for(const f of rawTeam.statistics)if(/fumbl|intercept|turnover/i.test(f.name))schema[f.name]=(schema[f.name]??0)+1;
  const lost=ts['Team fumbles lost'],rawTotal=explicitTeamTotal(raw,t,'fumbles'),total=count(rawTotal)&&count(lost)&&rawTotal>=lost?rawTotal:null;
  for(const [stat,budget] of [['Fumbles Lost',lost],['Fumbles',total]]){
   const proof=reconciled(rs,stat,budget);
   // Explicit player box stats and complete nonnegative team-budget exhaustion
   // establish a zero bound for other positive-action participants. Not an
   // imputation from a missing category and not a canonical observation.
   if(proof)for(const r of rs)if(played(r))results.push({gameId:g.id,team:t,date:g.date,playerKey:r.playerKey,stat,value:own(r,stat)?r.stats[stat]:0,proof:own(r,stat)?'EXPLICIT_BOX_RECONCILED':'TEAM_TOTAL_EXHAUSTED_ZERO_BOUND'});
  }
  // Player-specific count constraint: interception TD cannot exceed that
  // player's explicit interceptions. For nonzero INT, require explicit TD.
  for(const r of rs)if(played(r)&&count(r.stats['Defensive Interceptions'])){
   const ints=r.stats['Defensive Interceptions'],td=r.stats['Interception TDs'];
   if(own(r,'Interception TDs')?count(td)&&td<=ints:ints===0)results.push({gameId:g.id,team:t,date:g.date,playerKey:r.playerKey,stat:'Interception TDs',value:own(r,'Interception TDs')?td:0,proof:own(r,'Interception TDs')?'EXPLICIT_BOX':'PLAYER_INTERCEPTION_ZERO_BOUND'});
  }
 }
 return {results,schema};
}
function overlay(rows,candidates){
 const by=new Map();for(const c of candidates){
  if(!stats.includes(c.stat)||!count(c.value)||!['EXPLICIT_BOX','EXPLICIT_BOX_RECONCILED','TEAM_TOTAL_EXHAUSTED_ZERO_BOUND','PLAYER_INTERCEPTION_ZERO_BOUND'].includes(c.proof))throw Error('CANDIDATE_SCHEMA');
  const k=key(c),m=by.get(k)??new Map();if(m.has(c.stat))throw Error('DUPLICATE_PROOF');m.set(c.stat,c);by.set(k,m);
 }
 const found=new Set(),out=[];
 for(const r of rows){
  const k=key(r),m=by.get(k),s={...r.stats};for(const f of stats)delete s[f];
  if(m){if(found.has(k))throw Error('DUPLICATE_PLAYER_GAME');found.add(k);
   for(const [f,c] of m){if(c.date!==r.date||own(r,f)&&r.stats[f]!==c.value)throw Error('ARCHIVE_CONFLICT');s[f]=c.value;}
  }
  if(Object.keys(s).length)out.push({...r,stats:s});
 }
 if(found.size!==by.size)throw Error('UNMATCHED_PROOF');return out;
}
function run(){
 const a=loadAll(),reports=[],all=[];
 for(const year of [2024,2025]){
  const x=a[year],by=new Map();for(const r of x.rows){const group=by.get(r.gameId)??[];group.push(r);by.set(r.gameId,group);}
  const schema={},proofs={},games={};let valid=0;
  for(const g of x.games){
   const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':x.dir,raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')),s=sourceTeamStats(raw,g);
   if(!s)continue;valid++;
   const q=auditGame(g,raw,by.get(g.id)??[],s.teams);all.push(...q.results);
   for(const [k,v] of Object.entries(q.schema))schema[k]=(schema[k]??0)+v;
   for(const r of q.results){const k=r.stat+'|'+r.proof;proofs[k]=(proofs[k]??0)+1;(games[r.stat]??=new Set()).add(g.id);}
  }
  reports.push({year,games:x.games.length,sourcedGames:valid,teamFieldSchema:schema,proofs,gamesWithProof:Object.fromEntries(Object.entries(games).map(([k,v])=>[k,v.size]))});
 }
 const y={};for(const year of [2024,2025])y[year]={games:a[year].games,rows:overlay(a[year].rows,all.filter(c=>c.date.startsWith(String(year))))};
 const scopes=transfer(y[2024],y[2025]).results.filter(r=>stats.includes(r.stat));
 const report={contract:'ncaaf-turnover-budget-shadow-v1',reports,scopes,measuredScopes:scopes.filter(r=>r.metrics).length,verifiedOutcomesAdded:0,sourceRequests:0,paidRequests:0,calibrationVerified:false,projection_enabled:false,limitations:['Exact budget zero bounds, not source-explicit zeros; conditional on recorded positive action and reconciled team box, not independent prospective evidence.','Unreconciled team games and absent player observations remain ungraded. Fumble recoveries are excluded pending all-recovery semantics.','Unchanged five-prior and 100/30/20 thresholds, synthetic lines only.']};
 fs.writeFileSync('.ncaaf-school-evidence/turnover-budget-shadow-v1.json',JSON.stringify({report,proofs:all}));console.log('NCAAF_TURNOVER_BUDGET_SHADOW',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={played,reconciled,explicitTeamTotal,auditGame,overlay};
