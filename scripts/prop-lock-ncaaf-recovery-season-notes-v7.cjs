'use strict';
const fs=require('node:fs');
const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {teamProof}=require('./prop-lock-ncaaf-full-recovery-budget-v1.cjs');
const {overlay}=require('./prop-lock-ncaaf-school-turnover-totals-v1.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {eligible}=require('./prop-lock-ncaaf-participant-target-plan-v1.cjs');
const {played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),side=(id,t)=>id+'|'+t;
const count=v=>Number.isSafeInteger(v)&&v>=0,norm=s=>typeof s==='string'?s.replace(/[^a-z0-9]/gi,'').toLowerCase():'';
function validateSource(s){
 if(!/^\d+$/.test(s.team)||![2024,2025].includes(s.year)||!s.source.startsWith('https://')||s.games.length<10||new Set(s.games.map(r=>r[0])).size!==s.games.length||s.aggregate.length!==2)throw Error('SOURCE_SCOPE');
 if(s.games.some(r=>r.length!==8||!/^\d\d-\d\d$/.test(r[0])||!norm(r[1])||!r.slice(2).every(count)||r[5]>r[4]||r[7]>r[6]))throw Error('SOURCE_VALUES');
 const sums=[4,6].map(i=>s.games.reduce((a,r)=>[a[0]+r[i],a[1]+r[i+1]],[0,0]));
 const valid=sums.map((r,i)=>r.every((v,j)=>v===s.aggregate[i][j]));
 return {sums,valid};
}
function reconcile(s,r,g,raw,ts){
 const [date,opponent,score,oppScore,fumbles,lost,oppFumbles,oppLost]=r;
 if(g.date!==s.year+'-'+date||![g.home,g.away].includes(s.team))throw Error('GAME_IDENTITY');
 const other=g.home===s.team?g.away:g.home,c=raw.header.competitions[0].competitors,own=c.find(x=>x.team.id===s.team),opp=c.find(x=>x.team.id===other);
 if(!own||!opp||Number(own.score)!==score||Number(opp.score)!==oppScore||![opp.team.location,opp.team.displayName,opp.team.shortDisplayName,opp.team.name,opp.team.abbreviation].some(v=>norm(v)===norm(opponent)))throw Error('SCORE_OR_OPPONENT_CONFLICT');
 if(ts?.teams[s.team]?.['Team fumbles lost']!==lost||ts?.teams[other]?.['Team fumbles lost']!==oppLost)throw Error('LOSS_CONFLICT');
 return {other,totals:{[s.team]:{fumbles,lost},[other]:{fumbles:oppFumbles,lost:oppLost}}};
}
// Planning only: possible identity/date coverage, never inferred recovery stats.
function planTeams(archive,proofs,excluded,max=6){
 const seen=new Set(proofs.map(key)),byGame=new Map(),groups=new Map();
 for(const r of archive.rows){
  if(excluded.has(r.gameId)||seen.has(key(r))||!played(r))continue;
  seen.add(key(r));const v=byGame.get(r.gameId)??[];v.push({gameId:r.gameId,team:r.team,playerKey:r.playerKey,date:r.date});byGame.set(r.gameId,v);
 }
 for(const g of archive.games)if(byGame.has(g.id))for(const t of [g.home,g.away]){const v=groups.get(t)??[];v.push(g.id);groups.set(t,v);}
 const pool=[...proofs],used=new Set(),chosen=[],baseline=eligible(pool,-Infinity);let current=baseline;
 for(let i=0;i<max;i++){
  const candidates=[...groups].map(([team,ids])=>({team,ids:ids.filter(id=>!used.has(id))})).filter(x=>x.ids.length>=3).sort((a,b)=>b.ids.length-a.ids.length||a.team.localeCompare(b.team)).slice(0,20);
  let best=null;
  for(const c of candidates){const rows=c.ids.flatMap(id=>byGame.get(id)),after=eligible([...pool,...rows],-Infinity),gain=[...after].filter(id=>!current.has(id)).length,score=gain*10000+c.ids.length*100+rows.length;
   if(!best||score>best.score)best={...c,rows,after,gain,score};}
  if(!best)break;
  best.ids.forEach(id=>used.add(id));pool.push(...best.rows);current=best.after;
  chosen.push({team:best.team,gameIds:best.ids,possibleRows:best.rows.length,hypotheticalNewGames:best.gain,hypotheticalTotalGames:current.size});
 }
 return {baselineIdentityDateGames:baseline.size,hypotheticalGames:current.size,chosen};
}
function run(){
 const a=loadAll(),q=read('full-recovery-budget-v1'),prior=read('recovery-target-totals-v1'),school=read('school-turnover-totals-v1'),last=read('final-fumble-books-v1'),previous=read('recovery-season-notes-v1'),second=read('recovery-season-notes-v2'),third=read('recovery-season-notes-v3'),fourth=read('recovery-season-notes-v4'),fifth=read('recovery-season-notes-v5'),sixth=read('recovery-season-notes-v6'),manifest=require('./prop-lock-ncaaf-recovery-season-notes-v7.json'),target=require('./prop-lock-ncaaf-recovery-target-totals-v1.json');
 if(q.report.games!==153||prior.report.verified!==10||prior.added.length!==421||q.report.verifiedOutcomesAdded!==0||prior.report.verifiedOutcomesAdded!==0||manifest.length!==3||manifest.reduce((n,s)=>n+s.games.length,0)!==38||sixth.report.sourceGameRows!==180||sixth.added.length!==5162||sixth.report.verifiedOutcomesAdded!==0||fifth.report.sourceGameRows!==101||fifth.added.length!==2151||fifth.report.verifiedOutcomesAdded!==0||fourth.report.sourceGameRows!==92||fourth.added.length!==2578||fourth.report.verifiedOutcomesAdded!==0||third.report.sourceGameRows!==52||third.added.length!==1442||third.report.verifiedOutcomesAdded!==0||second.report.sourceGameRows!==49||second.added.length!==154||second.report.verifiedOutcomesAdded!==0||previous.report.sourceGameRows!==48||previous.added.length!==512||previous.report.verifiedOutcomesAdded!==0||manifest.some(s=>!validateSource(s).valid.every(Boolean)||s.gameSources.length!==s.games.length||new Set(s.gameSources).size!==s.games.length||s.gameSources.some(u=>!u.startsWith('https://')||!u.includes('/boxscore/')&&!/^https:\/\/goduke\.com\/documents\/download\/2024\/10\/18\/36571-2\.PDF#page=3$/.test(u))))throw Error('PRIOR_SCOPE');
 const oldTotals=new Map([...school.reports,...last.reports].map(r=>[r.id,r.totals]));for(const s of target)oldTotals.set(s.gameId,s.teams);
 const previousIds=new Set([...previous.report.diagnostics,...previous.report.failures,...second.report.diagnostics,...second.report.failures,...third.report.diagnostics,...third.report.failures,...fourth.report.diagnostics,...fourth.report.failures,...fifth.report.diagnostics,...fifth.report.failures,...sixth.report.diagnostics,...sixth.report.failures].map(r=>r.id).filter(Boolean));
 const priorSides=new Set([...q.proofs.BOX_SCHOOL_AND_OWN_EVENT,...prior.added,...previous.added,...second.added,...third.added,...fourth.added,...fifth.added,...sixth.added].map(r=>side(r.gameId,r.team))),entries=new Map(),conflicts=new Set(),diagnostics=[],reports=[],failures=[];
 for(const s of manifest){
   const v=validateSource(s);reports.push({team:s.team,year:s.year,officialTotals:s.aggregate,reconstructedTotals:v.sums,validColumns:v.valid});
   for(const r of s.games){
    if(s.followingCalendarYearDates?.includes(r[0])){failures.push({team:s.team,date:r[0],reason:'OUTSIDE_CALENDAR_ARCHIVE'});continue;}
    const gs=a[s.year].games.filter(g=>g.date===s.year+'-'+r[0]&&[g.home,g.away].includes(s.team));
    if(gs.length!==1){failures.push({team:s.team,date:r[0],reason:'GAME_NOT_IN_RETAINED_ARCHIVE'});continue;}
    const {g,raw,rows}=archiveGame(a,gs[0].id);let x;
    try{x=reconcile(s,r,g,raw,sourceTeamStats(raw,g));}catch(e){failures.push({team:s.team,date:r[0],id:g.id,reason:e.message});continue;}
    for(const [i,t] of [s.team,x.other].entries()){
     const k=side(g.id,t),b=x.totals[t],p=oldTotals.get(g.id)?.[t];
     if(!v.valid[i]){diagnostics.push({id:g.id,team:t,status:'SEASON_COLUMN_TOTAL_CONFLICT'});continue;}
     if(p&&(p.fumbles!==b.fumbles||p.lost!==b.lost)){conflicts.add(k);diagnostics.push({id:g.id,team:t,status:'PRIOR_OFFICIAL_TOTAL_CONFLICT'});continue;}
     if(oldTotals.has(g.id)||previousIds.has(g.id)||priorSides.has(k)){diagnostics.push({id:g.id,team:t,status:'PRIOR_GAME_NOT_REOPENED'});continue;}
     if(entries.has(k)){const previous=entries.get(k).totals[t];if(previous.fumbles!==b.fumbles||previous.lost!==b.lost)conflicts.add(k);continue;}
     entries.set(k,{g,rows,team:t,totals:x.totals});
    }
   }
 }
 const added=[];for(const [k,e] of entries){
  if(conflicts.has(k)){diagnostics.push({id:e.g.id,team:e.team,status:'CROSS_SOURCE_CONFLICT'});continue;}
  const p=teamProof(e.g,e.team,e.rows,e.totals,[],[],new Set(),false);added.push(...p.proofs);diagnostics.push({id:e.g.id,team:e.team,status:p.status,proofs:p.proofs.length,max:p.max??null,sum:p.sum??null});
 }
 const results=[],planning=[];
 for(const [mode,base] of Object.entries(q.proofs)){
  const proofs=[...base,...prior.added,...previous.added,...second.added,...third.added,...fourth.added,...fifth.added,...sixth.added,...added];if(new Set(proofs.map(key)).size!==proofs.length)throw Error('DUPLICATE_PROOF');
  const individual=transfer(...[2024,2025].map(y=>({games:a[y].games,rows:overlay(a[y].rows,proofs.filter(c=>c.date.startsWith(String(y))))}))).results.filter(r=>r.stat==='Fumbles Recovered');
  results.push({mode,individual});
  if(mode==='BOX_SCHOOL_AND_OWN_EVENT')for(const year of [2024,2025]){
   const excluded=new Set([...oldTotals.keys(),...previousIds,...diagnostics.map(r=>r.id),...failures.map(r=>r.id)]);
   const p=planTeams(a[year],proofs.filter(r=>r.date.startsWith(String(year))),excluded);
   for(const c of p.chosen){const {raw}=archiveGame(a,c.gameIds[0]);c.name=raw.header.competitions[0].competitors.find(x=>x.team.id===c.team)?.team.displayName??c.team;}
   planning.push({year,...p});
  }
 }
 const report={contract:'ncaaf-recovery-season-notes-v7',reports,sourceGameRows:manifest.reduce((n,s)=>n+s.games.length,0),failures,diagnostics,addedRows:added.length,results,planning,planningOnly:true,paidRequests:0,runnerSourceRequests:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,limitations:['Manually checked official school box scores, with one source URL per game and a separate season-total source. Each own/opponent column must reconcile to published season totals before use; both individual game loss totals, opponent and score must match archive. Existing contradictory totals withheld, no prior evidence overwritten.','Only exact exhausted cap player rows with positive archived action. Conditional historical research; no prospective or market verification.']};
 fs.writeFileSync('.ncaaf-school-evidence/recovery-season-notes-v7.json',JSON.stringify({report,added}));console.log('NCAAF_RECOVERY_SEASON_NOTES_V7',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={validateSource,reconcile,planTeams};
