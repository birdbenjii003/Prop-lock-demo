'use strict';
// Historical team-volume proxy, NEVER individual snaps or future participation.
const stats=['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries'];
const passStats=new Set(['Sacks','Passes Defended','QB Hurries']);
const key=(g,t)=>JSON.stringify([g,t]),pk=r=>JSON.stringify([r.gameId,r.team,r.playerKey]);
const day=d=>Date.parse(d)/86400000,mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
const integer=x=>/^\d+$/.test(String(x))&&Number(x)<=150?Number(x):null;
function teamVolume(raw,g){
 const teams=raw.boxscore?.teams;if(!Array.isArray(teams)||teams.length!==2)return null;const out={};
 for(const t of [g.home,g.away]){
  const hit=teams.filter(x=>x.team?.id===t);if(hit.length!==1||!Array.isArray(hit[0].statistics))return null;
  const entries=hit[0].statistics,field=n=>{const a=entries.filter(x=>x.name===n);return a.length===1?String(a[0].displayValue):null;};
  const p=field('completionAttempts')?.match(/^(\d+)[-/](\d+)$/),rr=field('rushingAttempts-yards')?.match(/^(\d+)-(-?\d+)$/),r=field('rushingAttempts'),pass=p?integer(p[2]):null,run=r===null?(rr?integer(rr[1]):null):integer(r);
  if(pass===null||run===null||p&&Number(p[1])>pass||rr&&integer(rr[1])!==run||pass+run<=0||pass+run>200)return null;
  out[t]={all:pass+run,pass,run};
 }
 return out;
}
function exposureIndex(games,volumes){
 const by=new Map(),history=new Map();
 for(const g of [...games].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))){
  const v=volumes.get(g.id);if(!v)return null;
  for(const [team,opp] of [[g.home,g.away],[g.away,g.home]]){
   const entry={gameId:g.id,date:g.date,team,opponent:opp,own:v[team],allowed:v[opp]};by.set(key(g.id,team),entry);
   const a=history.get(team)??[];a.push(entry);history.set(team,a);
  }
 }
 return {by,history};
}
function forecast(index,g,team,opp,unit){
 const get=t=>(index.history.get(t)??[]).filter(x=>x.date<g.date&&day(g.date)-day(x.date)<=45).slice(-3);
 const a=get(team),b=get(opp);
 if(a.length!==3||b.length!==3||new Set(a.map(x=>x.date)).size!==3||new Set(b.map(x=>x.date)).size!==3)return null;
 const v=(mean(a.map(x=>x.allowed[unit]))+mean(b.map(x=>x.own[unit])))/2;
 return v>0?{volume:v,ownPrior:a.map(x=>x.gameId),opponentPrior:b.map(x=>x.gameId),through:[...a,...b].map(x=>x.date).sort().at(-1)}:null;
}
function buildCases(rows,index,roles=new Map()){
 const groups=new Map(),cases=[],diagnostics={},bump=x=>diagnostics[x]=(diagnostics[x]??0)+1;
 for(const r of rows)if(r.completed&&r.categories?.includes('defensive')){
  const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);
 }
 for(const a of groups.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));
  let prior=[],last=null;
  for(const r of a){
   if(last&&(last.team!==r.team||day(r.date)-day(last.date)>45))prior=[];
   if(last?.date===r.date){prior=[];bump('SAME_DAY_CONFLICT');last=r;continue;}
   const previous=prior.filter(x=>x.date<r.date&&day(r.date)-day(x.date)<=45);
   for(const stat of stats){
    const actual=r.stats[stat];if(!Number.isFinite(actual)||actual<0)continue;
    const h=previous.filter(x=>Number.isFinite(x.stats[stat])&&x.stats[stat]>=0).slice(-5);
    if(h.length!==5){bump('INSUFFICIENT_PLAYER_HISTORY');continue;}
    const unit=passStats.has(stat)?'pass':'all',historical=h.map(x=>index.by.get(key(x.gameId,x.team))?.allowed?.[unit]);
    if(historical.some(v=>!Number.isFinite(v)||v<=0)){bump('HISTORICAL_TEAM_VOLUME_MISSING');continue;}
    const f=forecast(index,r,r.team,r.opponent,unit);if(!f){bump('TEAM_FORECAST_HISTORY_MISSING');continue;}
    if(f.through>=r.date||h.at(-1).date>=r.date)throw Error('TARGET_LEAKAGE');
    const baseline=mean(h.map(x=>x.stats[stat])),expected=h.reduce((n,x)=>n+x.stats[stat],0)/historical.reduce((n,v)=>n+v,0)*f.volume;
    // A prior school starter label is descriptive; missing school listings are unknown, not zero.
    const pastRoles=h.map(x=>roles.get(pk(x))).filter(x=>x==='DEFENSE_STARTER'||x==='LISTED_SUBSTITUTE_DEFENSIVE_BOX');
    const role=pastRoles.length>=3?pastRoles.filter(x=>x==='DEFENSE_STARTER').length/pastRoles.length:null;
    cases.push({stat,playerKey:r.playerKey,gameId:r.gameId,team:r.team,date:r.date,actual,baseline,teamOpportunity:expected,teamVolumeForecast:f.volume,unit,priorThrough:h.at(-1).date,teamPriorThrough:f.through,priorRoleCount:pastRoles.length,priorStarterFraction:role});
   }
   prior.push(r);last=r;
  }
 }
 return {cases,diagnostics};
}
const coverage=a=>({cases:a.length,games:new Set(a.map(x=>x.gameId)).size,players:new Set(a.map(x=>x.playerKey)).size});
const ready=a=>a.cases>=100&&a.games>=30&&a.players>=20;
function compare(a){
 const c=coverage(a);if(!a.length)return {...c,baselineMAE:null,proxyMAE:null,improvement:null,rolePaired:0};
 const baselineMAE=mean(a.map(x=>Math.abs(x.actual-x.baseline))),proxyMAE=mean(a.map(x=>Math.abs(x.actual-x.teamOpportunity)));
 return {...c,baselineMAE,proxyMAE,improvement:baselineMAE>0?(baselineMAE-proxyMAE)/baselineMAE:null,rolePaired:a.filter(x=>x.priorStarterFraction!==null).length};
}
function decision(cal,hold){
 const c=compare(cal),h=compare(hold),selected=ready(c)&&c.improvement!==null&&c.improvement>=.01;
 return {calibration:c,holdout:h,selectedOnCalibration:selected,status:!ready(c)||!ready(h)?'INSUFFICIENT_PAIRED_COVERAGE':!selected?'KEEP_BASELINE_CALIBRATION_NO_GAIN':h.improvement!==null&&h.improvement>=.01?'RETROSPECTIVE_TEAM_OPPORTUNITY_GAIN':'KEEP_BASELINE_HOLDOUT_NO_GAIN'};
}
function run(){
 const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json','utf8')),snap=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/defensive-snap-source-v2.json','utf8'));
 if(snap.identityPending!==0||snap.identityLinkedReportedRows!==4||snap.canonicalSnapRows!==0||p.report.contract!=='ncaaf-school-participation-gamebook-v2'||p.report.verifiedOutcomesAdded!==0)throw Error('VALIDATED_BASELINE_REQUIRED');
 const roles=new Map();for(const r of p.matches){const k=pk(r),v=r.participationRole==='defense'?'DEFENSE_STARTER':r.participationRole==='substitute'&&r.positiveDefenseAction?'LISTED_SUBSTITUTE_DEFENSIVE_BOX':null;if(!v)continue;if(roles.has(k)&&roles.get(k)!==v)throw Error('ROLE_CONFLICT');roles.set(k,v);}
 const years=[],all=[];
 for(const year of [2024,2025]){
  const arc=a[year],volumes=new Map(),gs=[];
  for(const g of arc.games){const x=archiveGame(a,g.id),v=teamVolume(x.raw,g);if(!v)continue;volumes.set(g.id,v);gs.push(g);}
  const index=exposureIndex(gs,volumes),result=buildCases(arc.rows,index,roles);
  all.push(...result.cases);years.push({year,archiveGames:arc.games.length,teamVolumeGames:gs.length,withheldGames:arc.games.length-gs.length,cases:result.cases.length,priorRolePaired:result.cases.filter(x=>x.priorStarterFraction!==null).length,diagnostics:result.diagnostics});
 }
 const scopes=stats.map(stat=>({stat,unit:passStats.has(stat)?'OPPONENT_RECORDED_PASS_ATTEMPTS_NOT_DROPBACKS':'OPPONENT_RECORDED_SCRIMMAGE_PLAYS_NOT_PLAYER_SNAPS',...decision(all.filter(x=>x.stat===stat&&x.date.startsWith('2024')),all.filter(x=>x.stat===stat&&x.date.startsWith('2025')))}));
 const report={contract:'ncaaf-defensive-opportunity-v1',years,scopes,schoolRoleRows:roles.size,matchedHistoricalCases:all.length,retrospectiveGainScopes:scopes.filter(x=>x.status==='RETROSPECTIVE_TEAM_OPPORTUNITY_GAIN').length,individualSnapRows:0,publicRequests:0,paidRequests:0,verifiedOutcomesAdded:0,canonicalScopesChanged:0,projection_enabled:false,calibrationVerified:false,limitations:['Only observed player defensive box entries are graded; unknown outcomes and unlisted participants are not zeros.','Expected team plays are based on three prior team defensive and three prior opponent offensive volumes, and five prior same-team player outcomes. Target-game plays and role are never inputs.','Pass attempts are not true pass-rush or coverage snaps. Starting frequency is descriptive only when three prior source roles exist.','2024 development and 2025 retrospective holdout, not independent prospective validation. No production activation.']};
 fs.writeFileSync('.ncaaf-school-evidence/defensive-opportunity-v1.json',JSON.stringify(report));console.log('NCAAF_DEFENSIVE_OPPORTUNITY_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={teamVolume,exposureIndex,forecast,buildCases,compare,decision,key,pk};
