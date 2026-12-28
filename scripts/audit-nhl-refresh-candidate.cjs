'use strict';
// Candidate only: never mutate the approved base or its 32 official recovery rows.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {verifyCurrent,manifest}=require('./nhl-current-retained-loader.cjs');
const {apply,verifiedRecovery}=require('./nhl-goalie-gap-recovery.cjs');
const {valid}=require('./nhl-current-historical.cjs');
const {createBrain}=require('./prop-lock-brain.cjs');
const {loadPeerArchive}=require('./nhl-trait-peer-archive.cjs');
const key=r=>r.playerKey+':'+r.gameId;
const sameCore=(a,b)=>['sport','playerKey','playerId','name','role','position','goalieRole','gameId','date','team','opp','venueSide','seconds'].every(k=>a[k]===b[k])&&JSON.stringify(a.stats)===JSON.stringify(b.stats);
const gapKey=g=>g.gameId+':'+g.team+':'+g.withheld.map(a=>String(a.playerId)).sort().join(',');
function compareCandidate(prior,candidate,recovery){
 assert.equal(candidate.schemaVersion,1);assert.equal(candidate.source,prior.source);
 assert.ok(candidate.rows.every(valid));assert.equal(candidate.rows.length,candidate.reports.reduce((n,r)=>n+r.rows,0));
 assert.deepEqual(candidate.reports.map(r=>r.season),[2026,2027]);
 assert.equal(candidate.reports[0].completedGames,1312);
 assert.ok(candidate.reports[1].completedGames>=prior.reports[1].completedGames);
 const old=new Map(prior.rows.map(r=>[key(r),r])),fresh=new Map(candidate.rows.map(r=>[key(r),r]));
 assert.equal(old.size,prior.rows.length);assert.equal(fresh.size,candidate.rows.length);
 const oldGames=new Set(prior.rows.map(r=>r.gameId)),newGames=new Set(),recovered=new Map(recovery.recovered.map(r=>[key(r),r]));
 const priorGaps=new Set(prior.reports.flatMap(r=>r.roleGaps).map(gapKey));
 const currentGaps=new Set(candidate.reports.flatMap(r=>r.roleGaps).map(gapKey));
 const conflicts=[];
 for(const [k,r] of old){
  const next=fresh.get(k);
  if(!next||!require('node:util').isDeepStrictEqual(r,next))conflicts.push({gameId:r.gameId,playerKey:r.playerKey,reason:next?'PRIOR_ROW_CHANGED':'PRIOR_ROW_MISSING'});
 }
 for(const [k,r] of recovered){
  assert.ok(verifiedRecovery(r));
  const next=fresh.get(k);
  if(next&&!sameCore(r,next))conflicts.push({gameId:r.gameId,playerKey:r.playerKey,reason:'OFFICIAL_RECOVERY_CONFLICT'});
  if(!next&&!currentGaps.has(r.gameId+':'+r.team+':'+r.playerId))conflicts.push({gameId:r.gameId,playerKey:r.playerKey,reason:'RECOVERY_SOURCE_GAP_CHANGED'});
 }
 const additions=[];
 for(const [k,r] of fresh){
  if(old.has(k)||recovered.has(k))continue;
  if(oldGames.has(r.gameId)){conflicts.push({gameId:r.gameId,playerKey:r.playerKey,reason:'UNREVIEWED_PRIOR_GAME_ADDITION'});continue;}
  newGames.add(r.gameId);additions.push(r);
 }
 for(const g of currentGaps)if(!priorGaps.has(g)&&oldGames.has(g.split(':')[0]))conflicts.push({gameId:g.split(':')[0],reason:'NEW_PRIOR_GAME_ROLE_GAP'});
 const newGaps=candidate.reports.flatMap(r=>r.roleGaps).filter(g=>!oldGames.has(g.gameId));
 const blockedGames=new Set(newGaps.map(g=>g.gameId));
 const accepted=additions.filter(r=>!blockedGames.has(r.gameId));
 const counts={priorRows:prior.rows.length,recoveredRows:recovery.recovered.length,sourceRows:candidate.rows.length,
  priorGames:oldGames.size,newGames:newGames.size,newRows:additions.length,acceptedNewGames:newGames.size-blockedGames.size,
  acceptedNewRows:accepted.length,newRoleGaps:newGaps.length,withheldNewGames:blockedGames.size,conflicts:conflicts.length};
 console.log('NHL_REFRESH_COMPARISON',JSON.stringify({...counts,conflictExamples:conflicts.slice(0,12),newGaps}));
 assert.equal(conflicts.length,0,'NHL_PREVIOUS_HISTORY_CONFLICT');
 assert.equal(newGames.size+oldGames.size,candidate.reports.reduce((n,r)=>n+r.completedGames,0));
 return {rows:[...recovery.rows,...accepted].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId)||a.playerKey.localeCompare(b.playerKey)),counts,newGaps};
}
function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const prior=verifyCurrent(fs.readFileSync(process.argv[2])),candidate=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
 const recovery=apply(prior,manifest),result=compareCandidate(prior,candidate,recovery);
 assert.equal(recovery.recovered.length,32);assert.equal(result.rows.length,recovery.rows.length+result.counts.acceptedNewRows);
 const peers=loadPeerArchive();assert.equal(peers.status,'VERIFIED_PEER_ARCHIVE');
 const brain=createBrain({NHL:{rows:result.rows,traitPeerArchive:peers}});
 const asOf=new Date().toISOString().slice(0,10);
 const selections=[];
 for(const [role,goalieRole,stat] of [['SKATER',null,'hits'],['GOALIE','STARTER','saves'],['GOALIE','RELIEVER','saves']]){
  const by=new Map();
  for(const r of result.rows.filter(r=>r.gameId.startsWith('202602')&&r.date<asOf&&r.role===role&&(!goalieRole||r.goalieRole===goalieRole))){const a=by.get(r.playerKey)??[];a.push(r);by.set(r.playerKey,a);}
  const group=[...by.values()].sort((a,b)=>b.length-a.length);
  let found=false;
  for(const a of group.slice(0,10)){
   const r=a.at(-1),req={sport:'NHL',playerKey:r.playerKey,role,stat,line:1.5,opponent:r.opp,...(goalieRole?{goalieRole}:{})},report=brain.research({...req,asOf});
   if(!report.report?.historicalReferences.length)continue;
   assert.equal(report.projection_enabled,false);assert.equal(report.calibrationVerified,false);assert.ok(report.details.deepDive.all.games>=a.length);
   selections.push({id:goalieRole??role,...req});found=true;break;
  }
  assert.ok(found,'NHL_CANDIDATE_ROLE_NOT_SEARCHABLE:'+role+'/'+goalieRole);
 }
 const scan=brain.scan({candidates:selections,asOf});if(scan.status!=='SCAN_PROCESSED')console.log('NHL_REFRESH_SCAN_DIAGNOSTIC',JSON.stringify(scan));assert.equal(scan.status,'SCAN_PROCESSED');assert.equal(scan.counts.uniqueResearchExecutions,3);
 const bytes=JSON.stringify(result.rows);if(process.argv[4])fs.writeFileSync(process.argv[4],bytes,{mode:0o600,flag:'wx'});console.log('NHL_REFRESH_CANDIDATE_PASS',JSON.stringify({...result.counts,combinedRows:result.rows.length,candidateRowsSha256:crypto.createHash('sha256').update(bytes).digest('hex'),roleChecks:3,paidRequests:0,promotionAllowed:false,predictionsEnabled:false}));
}
if(require.main===module)try{main();}catch(e){console.error(e.stack);process.exitCode=1;}
module.exports={compareCandidate};
