'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {cumulativeBatch,validateManifest,expand}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage6.cjs');
const manifest=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage6.json');
function fixture(){
 const archives={2024:{games:[],rows:[]},2025:{games:[],rows:[]}},q={report:{contract:'ncaaf-gamebook-expansion-v5',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,completeParticipationVerified:false,fullFumbleRecoverySemanticsVerified:false,ownTeamRecoveryVerified:true,failures:[]},reports:[],candidateRows:[]};
 function add(year,i,n){
  const date=year+'-09-'+String(i).padStart(2,'0'),id=year+'-'+i,g={id,date,home:'61',away:'2'};
  const rows=Array.from({length:n},(_,j)=>({gameId:id,date,team:'61',playerKey:'p'+j,interceptions:0,interceptionYards:0,defensiveRecoveries:0}));
  archives[year].games.push(g);archives[year].rows.push(...rows);
  return {rows,r:{gameId:id,date,candidateRows:n,identityMatched:n,stats:{interceptions:{existingConflict:0}}}};
 }
 let k=0;for(const year of [2024,2025])for(let i=1;i<=(year===2024?16:15);i++){const {rows,r}=add(year,i,41+(k++<20?1:0));q.reports.push(r);q.candidateRows.push(...rows);}
 const a=add(2024,17,10),b=add(2025,16,10);
 const next={report:{contract:'ncaaf-gamebook-expansion-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,reports:[a.r,b.r],schoolPdfRequests:2,failures:[]},candidateRows:[...a.rows,...b.rows]};
 return {archives,q,next};
}
test('preserve complete prior cache and report per-season expansion',()=>{const {archives,q,next}=fixture(),p=cumulativeBatch(q,archives),r=expand(p,next,archives);assert.equal(r.candidateRows.length,1311);assert.equal(r.reports.length,33);assert.equal(r.report.verifiedOutcomesAdded,0);assert.equal(r.report.calibrationVerified,false);assert.deepEqual(r.report.newGeorgiaGamesByYear,[{year:2024,games:1},{year:2025,games:1}]);});
test('reject partial prior or duplicate stage evidence',()=>{const {archives,q,next}=fixture(),p=cumulativeBatch(q,archives);const removed=q.candidateRows.pop();assert.throws(()=>cumulativeBatch(q,archives),/PRIOR_STAGE5/);q.candidateRows.push(removed);assert.throws(()=>expand(p,p,archives),/OVERLAPPING_STAGE_GAMES/);next.report.reports[0].stats.interceptions.existingConflict=1;assert.throws(()=>expand(p,next,archives),/CONFLICTING_CANDIDATE/);});
test('manifest is bounded and accepts only school PDF links',()=>{validateManifest(manifest);assert.throws(()=>validateManifest(manifest.slice(1)),/MANIFEST_SCOPE/);const m=structuredClone(manifest);m[0].url='https://example.com/test.pdf';assert.throws(()=>validateManifest(m),/NON_SCHOOL_URL/);});
