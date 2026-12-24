'use strict';
// Cross-source school team totals and positive-action/official-participation
// historical shadow. Exact budget bounds are not canonical observations.
const fs=require('node:fs');
const {loadAll,plan,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {extend}=require('./prop-lock-ncaaf-participant-shadow-v3.cjs');
const {transfer}=require('./prop-lock-ncaaf-season-transfer.cjs');
const {played,reconciled}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),key=r=>JSON.stringify([r.gameId,r.team,r.playerKey]),count=x=>Number.isSafeInteger(x)&&x>=0,own=(r,f)=>Object.hasOwn(r.stats,f),norm=s=>typeof s==='string'?s.replace(/[^a-z0-9]/gi,'').toUpperCase():'';
const fields=['Fumbles','Fumbles Lost','Fumbles Recovered','Interception TDs'];
function scope(a){
 const books=read('gamebook-expansion-v19'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2'),original=plan(a,books),new1=require('./prop-lock-ncaaf-new-participant-books-v1.json'),new2=require('./prop-lock-ncaaf-new-participant-books-v2.json');
 if(b1.report.reports.length!==14||b1.report.addedExactParticipants!==544||b2.report.reports.length!==5||b2.report.addedExactParticipants!==204||b1.report.verifiedOutcomesAdded!==0||b2.report.verifiedOutcomesAdded!==0)throw Error('PRIOR_BOOKS_SCOPE');
 const retained=new Set([...b1.report.reports,...b2.report.reports].map(r=>r.gameId));
 const all=[...original,...[...new1,...new2].filter(s=>retained.has(s.gameId)&&!b1.report.failures.some(f=>f.gameId===s.gameId&&new1.includes(s)))];
 if(all.length!==148||new Set(all.map(r=>r.gameId)).size!==148)throw Error('BOOK_SCOPE');
 for(const s of all){const {g,raw}=archiveGame(a,s.gameId);if(g.date!==s.date||![g.home,g.away].every(t=>Object.values(s.teams).includes(t))||Object.entries(s.teams).some(([n,t])=>Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t)?.score)!==s.scores[n]))throw Error('MANIFEST_IDENTITY');}
 return all;
}
function resolve(g,raw,teams,src){
 if(src.gameId!==g.id||src.date!==g.date||!Array.isArray(src.columns)||src.columns.length!==2||new Set(src.columns.map(c=>c.label)).size!==2||[g.home,g.away].some(t=>src.scores?.[t]!==Number(raw.header.competitions[0].competitors.find(c=>c.team.id===t)?.score)))throw Error('SOURCE_IDENTITY');
 for(const c of src.columns)if(!['fumbles','lost','interceptions','interceptionTDs'].every(f=>count(c[f]))||!Number.isSafeInteger(c.interceptionYards)||c.lost>c.fumbles||c.interceptionTDs>c.interceptions)throw Error('SOURCE_VALUES');
 const aliases=t=>{const p=raw.header.competitions[0].competitors.find(c=>c.team.id===t).team;return new Set([p.abbreviation,p.shortDisplayName,p.displayName,p.name,p.location].map(norm).filter(Boolean));};
 const permutations=[[g.home,g.away],[g.away,g.home]].filter(order=>order.every((t,j)=>{
   const c=src.columns[j],opp=order[1-j],other=aliases(opp);return !other.has(c.label)&&c.lost===teams[t]?.['Team fumbles lost']&&c.interceptions===teams[opp]?.['Team interceptions thrown'];
 }));
 const exact=permutations.filter(order=>order.every((t,j)=>aliases(t).has(src.columns[j].label)));
 const selected=exact.length===1?exact[0]:permutations.length===1?permutations[0]:null;
 if(!selected){
  // If both mappings give exactly the same numbers, identity is symmetric.
  const same=permutations.length===2&&['fumbles','lost','interceptions','interceptionYards','interceptionTDs'].every(f=>src.columns[0][f]===src.columns[1][f]);
  if(!same)throw Error('TEAM_COLUMNS_UNRESOLVED');
 }
 const order=selected??[g.home,g.away];return Object.fromEntries(order.map((t,j)=>[t,src.columns[j]]));
}
function prove(g,rows,totals,participants,school){
 const out=[],status={};
 const add=(r,stat,value,proof)=>out.push({gameId:g.id,team:r.team,date:g.date,playerKey:r.playerKey,stat,value,proof});
 const mark=(s,n)=>{const k=s+'|'+n;status[k]=(status[k]??0)+1;};
 for(const t of [g.home,g.away]){
  const opp=t===g.home?g.away:g.home,rs=rows.filter(r=>r.team===t),sum=totals[t],sc=school.filter(r=>r.team===t);
  const part=r=>played(r)||participants.has(key(r));
  for(const [stat,budget] of [['Fumbles',sum.fumbles],['Fumbles Lost',sum.lost],['Interception TDs',sum.interceptionTDs]]){
   if(!reconciled(rs,stat,budget)){mark(stat,'TEAM_PLAYER_BUDGET_NOT_EXHAUSTED');continue;}
   mark(stat,'TEAM_PLAYER_BUDGET_EXHAUSTED');
   for(const r of rs)if(part(r)&&(stat!=='Interception TDs'||participants.has(key(r))||r.categories.includes('defensive')&&played(r))){
    add(r,stat,own(r,stat)?r.stats[stat]:0,own(r,stat)?'CROSS_SOURCE_EXPLICIT_BOX':'INDEPENDENT_TEAM_TOTAL_EXHAUSTED_ZERO_BOUND');
   }
  }
  // No own-team recovery can have occurred when every own fumble was lost.
  // School defensive recovery table must account for every opponent loss.
  // This is an outcome-conditioned subset, not complete all-recovery semantics.
  if(sum.fumbles!==sum.lost||sc.reduce((n,r)=>n+r.defensiveRecoveries,0)!==totals[opp].lost||sc.some(r=>!count(r.defensiveRecoveries))){mark('Fumbles Recovered','OWN_OR_UNRECONCILED_RECOVERY');continue;}
  if(sc.some(c=>{const r=rs.find(r=>key(r)===key(c));return !r||own(r,'Fumbles Recovered')&&r.stats['Fumbles Recovered']!==c.defensiveRecoveries;})){mark('Fumbles Recovered','PLAYER_VALUE_CONFLICT');continue;}
  mark('Fumbles Recovered','OPPONENT_LOSSES_EXHAUSTED_NO_OWN_RECOVERY');
  for(const c of sc){const r=rs.find(r=>key(r)===key(c));if(participants.has(key(r)))add(r,'Fumbles Recovered',c.defensiveRecoveries,'SCHOOL_EXPLICIT_RECOVERY_NO_OWN_RECOVERY');}
 }
 return {out,status};
}
function overlay(rows,proofs){
 const by=new Map();for(const c of proofs){if(!fields.includes(c.stat)||!count(c.value))throw Error('PROOF_INVALID');const m=by.get(key(c))??new Map();if(m.has(c.stat))throw Error('DUPLICATE_PROOF');m.set(c.stat,c);by.set(key(c),m);}
 const seen=new Set(),out=[];for(const r of rows){const m=by.get(key(r)),s={...r.stats};for(const f of fields)delete s[f];if(m){if(seen.has(key(r)))throw Error('DUPLICATE_GAME_ROW');seen.add(key(r));for(const [f,c] of m){if(c.date!==r.date||own(r,f)&&r.stats[f]!==c.value)throw Error('PROOF_CONFLICT');s[f]=c.value;}}if(Object.keys(s).length)out.push({...r,stats:s});}
 if(seen.size!==by.size)throw Error('UNMATCHED_PROOF');return out;
}
function audit(a,manifest,input){
 const ids=read('school-roster-identity-probe-v2'),books=read('gamebook-expansion-v19'),prior=read('participation-gamebook-v2'),b1=read('new-participant-books-v1'),b2=read('new-participant-books-v2');
 if(ids.report.matchedReports!==102||input.length!==manifest.length||new Set(input.map(x=>x.gameId)).size!==manifest.length)throw Error('INPUT_SCOPE');
 const base=extend(books.candidateRows,ids.identityCandidates,prior.matches,new Set(ids.results.map(x=>x.gameId)));
 const school=[...books.candidateRows,...b1.newCandidates,...b2.newCandidates],participants=new Set([...base.match,...b1.newMatches,...b2.newMatches].map(key)),all=[],failures=[],reports=[],status={};
 for(const s of manifest){const inputRow=input.find(x=>x.gameId===s.gameId);if(!inputRow)throw Error('RESULT_MISSING');if(inputRow.error){failures.push({id:s.gameId,reason:inputRow.error});continue;}
  try{const {g,raw,rows}=archiveGame(a,s.gameId),ts=sourceTeamStats(raw,g);if(!ts)throw Error('TEAM_SOURCE_MISSING');const totals=resolve(g,raw,ts.teams,inputRow),q=prove(g,rows,totals,participants,school.filter(c=>c.gameId===g.id));all.push(...q.out);reports.push({id:g.id,date:g.date,totals,proofs:q.out.length});for(const [k,v] of Object.entries(q.status))status[k]=(status[k]??0)+v;
  }catch(e){failures.push({id:s.gameId,reason:e.message});}
 }
 const q=transfer(...[2024,2025].map(y=>({games:a[y].games,rows:overlay(a[y].rows,all.filter(c=>c.date.startsWith(String(y))))})));
 const scopes=q.results.filter(r=>fields.includes(r.stat)),report={contract:'ncaaf-school-turnover-totals-v1',requested:manifest.length,verified:reports.length,failures,status,proofCounts:Object.fromEntries(fields.map(s=>[s,all.filter(r=>r.stat===s).length])),scopes,measuredScopes:scopes.filter(r=>r.metrics).length,verifiedOutcomesAdded:0,paidRequests:0,calibrationVerified:false,projection_enabled:false,limitations:['Conditional retrospective benchmark, independently reconciled school totals, not full market grading or prospective selection.','Fumble recovery subset explicitly excludes games with an own-team nonlost fumble. Synthetic lines and unchanged sample requirements.']};
 return {report,reports,proofs:all};
}
if(require.main===module)try{const a=loadAll(),m=scope(a);if(process.argv[2]==='plan')fs.writeFileSync(process.argv[3],JSON.stringify(m));else if(process.argv[2]==='audit'){const q=audit(a,m,JSON.parse(fs.readFileSync(process.argv[3],'utf8')));fs.writeFileSync('.ncaaf-school-evidence/school-turnover-totals-v1.json',JSON.stringify(q));console.log('NCAAF_SCHOOL_TURNOVER_TOTALS',JSON.stringify(q.report));}else throw Error('UNKNOWN_COMMAND');}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={resolve,prove,overlay};
