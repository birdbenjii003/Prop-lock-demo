'use strict';
// Offline conditional benchmark on independently listed participants with
// explicit school defense-table values; no inferred stat zeros or role snaps.
const fs=require('node:fs');
const key=(game,team,player)=>JSON.stringify([game,team,player]);
function selection(school,identity){
 if(new Set(identity.map(r=>key(r.gameId,r.team,String(r.playerId)))).size!==identity.length)throw Error('DUPLICATE_IDENTITY');
 const ids=new Map(identity.map(r=>[key(r.gameId,r.team,String(r.playerId)),r])),match=[],starters=[];
 for(const r of school){
  const i=ids.get(key(r.gameId,r.team,r.playerKey.replace(/^ncaaf:espn:/,'')));
  if(!i)continue;if(!i.inNormalizedBox)throw Error('CANDIDATE_BOX_CONFLICT');
  match.push(r);if(i.role==='defense')starters.push(r);
 }
 return {match,starters};
}
function returnWitness(e){
 // Only a unique explicit return length following interception; no yardage
 // inferred from field position, touchbacks, or other play segments.
 if(e.conflict||/\b(?:penalty|review|overturned|no play|lateral|fumble[ds]?)\b/i.test(e.text))return null;
 const m=e.text.match(/\bintercept(?:ed|ion)\b([\s\S]*)/i);if(!m)return null;
 const n=[...m[1].matchAll(/\breturn(?:s|ed)?\s+(?:for\s+)?(?:(-?\d+)\s+(?:yds?|yards?)|no gain)\b/gi)];
 if(n.length!==1)return null;
 const yards=n[0][1]===undefined?0:Number(n[0][1]);if(!Number.isSafeInteger(yards)||Math.abs(yards)>100)return null;
 const td=/^Interception Return Touchdown$/i.test(e.type)&&/\b(?:TD|touchdown)\b/i.test(m[1]);
 return {yards,positiveTd:td};
}
function returnAudit(g,events,candidates,school,box){
 const by=new Map(events.map(e=>[e.id,e])),rows=new Map(),counts={};
 const bump=k=>{counts[k]=(counts[k]??0)+1;};
 for(const c of candidates.filter(r=>r.role==='interception')){
  if(c.gameId!==g.id||!by.has(c.playId))throw Error('INTERCEPTION_EVENT_SCOPE');
  const k=key(g.id,c.team,c.playerId),a=rows.get(k)??[];a.push(returnWitness(by.get(c.playId)));rows.set(k,a);
 }
 for(const r of school.filter(r=>r.interceptions>0)){
  const k=key(g.id,r.team,r.playerKey.replace(/^ncaaf:espn:/,'')),a=rows.get(k)??[];
  if(a.length!==r.interceptions){bump('school_count_incomplete');continue;}
  if(a.some(v=>v===null)){bump('return_yards_incomplete');continue;}
  const yards=a.reduce((s,v)=>s+v.yards,0);bump(yards===r.interceptionYards?'school_yards_match':'school_yards_conflict');
  const td=a.filter(v=>v.positiveTd).length;
  if(td>0){const b=box.find(x=>key(g.id,x.team,String(x.playerId))===k);bump('explicit_positive_td_rows');if(Number.isSafeInteger(b?.stats?.['Interception TDs']))bump(b.stats['Interception TDs']===td?'positive_td_box_match':'positive_td_box_conflict');else bump('positive_td_box_missing');}
 }
 return counts;
}
function run(){
 const {loadAll,archiveGame,plan}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{overlay}=require('./prop-lock-ncaaf-school-shadow-benchmark.cjs'),{transfer}=require('./prop-lock-ncaaf-season-transfer.cjs'),{plays}=require('./prop-lock-ncaaf-turnover-identity-v2.cjs');
 const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
 const a=loadAll(),books=read('gamebook-expansion-v19'),ids=read('school-roster-identity-probe-v2'),q=read('turnover-quarantine-v1');
 const planned=new Set(plan(a,books).map(r=>r.gameId)),games=new Set(ids.results.map(r=>r.gameId));
 if(ids.report.contract!=='ncaaf-school-roster-identity-probe-v2'||ids.report.matchedReports!==102||ids.identityCandidates.length!==10646||games.size!==102||[...games].some(id=>!planned.has(id))||q.report.contract!=='ncaaf-turnover-quarantine-v1'||q.report.remainingExcessRows!==0||q.report.verifiedOutcomesAdded!==0||q.candidates.length!==316)throw Error('STALE_EVIDENCE');
 const picked=selection(books.candidateRows,ids.identityCandidates),results=[];
 for(const [cohort,selected] of [['EXACT_LISTED_PARTICIPANT_WITH_DEFENSIVE_TABLE',picked.match],['EXACT_DEFENSE_STARTER_WITH_DEFENSIVE_TABLE',picked.starters]]){
  const p=overlay(a[2024].rows,selected.filter(c=>c.date.startsWith('2024')),()=>true),c=overlay(a[2025].rows,selected.filter(c=>c.date.startsWith('2025')),()=>true);
  const b=transfer({games:a[2024].games,rows:p.rows},{games:a[2025].games,rows:c.rows});
  const scopes=b.results.filter(r=>['Defensive Interceptions','Interception Yards'].includes(r.stat));
  results.push({cohort,explicitRows:p.selected+c.selected,rows2024:p.selected,rows2025:c.selected,measuredScopes:scopes.filter(r=>r.metrics).length,scopes});
 }
 const returnEvidence={};
 for(const id of games){
  const {g,raw,rows}=archiveGame(a,id),v=returnAudit(g,plays(raw),q.candidates.filter(r=>r.gameId===id),books.candidateRows.filter(r=>r.gameId===id),rows);
  for(const [k,n] of Object.entries(v))returnEvidence[k]=(returnEvidence[k]??0)+n;
 }
 const report={contract:'ncaaf-participant-shadow-v2',games:games.size,results,returnEvidence,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,independentHoldout:false,sourceRequests:0,paidRequests:0,limitations:['Only official same-game listed players with explicit school defensive table entries. No assumption of defensive snap count, complete identities, or pregame role.','Interception returns are diagnostics, not graded outcomes. No zero TD inferred from absent text.','Same unchanged chronological five-prior case and 100/30/20 gates. Synthetic lines; no market settlement.']};
 fs.writeFileSync('.ncaaf-school-evidence/participant-shadow-v2.json',JSON.stringify(report));console.log('NCAAF_PARTICIPANT_SHADOW_V2',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}
module.exports={selection,returnWitness,returnAudit};
