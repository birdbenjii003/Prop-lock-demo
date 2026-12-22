'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {cumulativeBatch,validateManifest,expand,depth}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage7.cjs');
const manifest=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage7.json');
function fixture(){
 const archives={2024:{games:[],rows:[]},2025:{games:[],rows:[]}},q={report:{contract:'ncaaf-gamebook-expansion-v6',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,ownTeamRecoveryVerified:true,failures:[]},reports:[],candidateRows:[]};
 function add(year,i,n){
  const date=year+'-09-'+String(i).padStart(2,'0'),id=year+'-'+i,g={id,date,home:'61',away:'2'};
  const rows=Array.from({length:n},(_,j)=>({gameId:id,date,team:'61',playerKey:'p'+j,interceptions:0,interceptionYards:0,defensiveRecoveries:0}));
  archives[year].games.push(g);archives[year].rows.push(...rows);
  return {rows,r:{gameId:id,date,candidateRows:n,identityMatched:n,stats:{interceptions:{existingConflict:0}}}};
 }
 let k=0;for(const year of [2024,2025])for(let i=1;i<=(year===2024?20:19);i++){const {rows,r}=add(year,i,40+(k++<37?1:0));q.reports.push(r);q.candidateRows.push(...rows);}
 const a=add(2024,21,10),b=add(2025,20,10);
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:[a.r,b.r],schoolPdfRequests:2,failures:[]},candidateRows:[...a.rows,...b.rows]};
 return {archives,q,next};
}
test('preserve complete prior cache and report per-season expansion',()=>{const {archives,q,next}=fixture(),p=cumulativeBatch(q,archives),r=expand(p,next,archives);assert.equal(r.candidateRows.length,1617);assert.equal(r.reports.length,41);assert.equal(r.report.verifiedOutcomesAdded,0);assert.equal(r.report.calibrationVerified,false);assert.deepEqual(r.report.newGeorgiaGamesByYear,[{year:2024,games:1},{year:2025,games:1}]);});
test('reject partial prior or duplicate stage evidence',()=>{const {archives,q,next}=fixture(),p=cumulativeBatch(q,archives);const removed=q.candidateRows.pop();assert.throws(()=>cumulativeBatch(q,archives),/PRIOR_STAGE6/);q.candidateRows.push(removed);assert.throws(()=>expand(p,p,archives),/OVERLAPPING_STAGE_GAMES/);next.report.reports[0].stats.interceptions.existingConflict=1;assert.throws(()=>expand(p,next,archives),/CONFLICTING_CANDIDATE/);});
test('manifest is bounded and accepts only school PDF links',()=>{validateManifest(manifest);assert.throws(()=>validateManifest(manifest.slice(1)),/MANIFEST_SCOPE/);const m=structuredClone(manifest);m[0].url='https://example.com/test.pdf';assert.throws(()=>validateManifest(m),/NON_SCHOOL_URL/);});

test('Georgia depth counts distinct dates only within a season and team',()=>{const rows=Array.from({length:5},(_,i)=>({team:'61',playerKey:'p',date:'2024-09-0'+(i+1)}));const extra=[{...rows[0]},{team:'2',playerKey:'p',date:'2024-09-06'},{team:'61',playerKey:'p',date:'2025-09-06'}];assert.equal(depth([...rows,...extra],2024).atLeastSixDates,0);assert.equal(depth([...rows,...extra,{team:'61',playerKey:'p',date:'2024-09-06'}],2024).atLeastSixDates,1);});
