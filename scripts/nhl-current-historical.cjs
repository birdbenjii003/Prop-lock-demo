'use strict';
// Admit only source-verified regular-season rows after exact opening-cache reconciliation.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {loadNhlOpening}=require('./multisport-retained-audit.cjs');
const {compare}=require('./nhl-trait-history-depth.cjs');
const {createBrain}=require('./prop-lock-brain.cjs');
const {fields}=require('./nhl-history-foundation.cjs');
const key=r=>r.playerKey+':'+r.gameId;
const date=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const valid=r=>r.sport==='NHL'&&Number.isSafeInteger(r.playerId)&&r.playerId>0&&r.playerKey==='nhl:'+r.playerId&&/^202[56]02\d{4}$/.test(r.gameId)&&date(r.date)&&typeof r.name==='string'&&r.name.trim()&&/^[1-9]\d*$/.test(r.team)&&/^[1-9]\d*$/.test(r.opp)&&r.team!==r.opp&&['home','away'].includes(r.venueSide)&&Number.isInteger(r.seconds)&&r.seconds>0&&r.seconds<=3900&&fields[r.role]?.every(k=>Number.isSafeInteger(r.stats?.[k])&&r.stats[k]>=0)&&(r.role==='GOALIE'?r.position==='G'&&['STARTER','RELIEVER'].includes(r.goalieRole)&&r.stats.saves+r.stats.goalsAgainst===r.stats.shotsAgainst:['C','L','R','D'].includes(r.position)&&r.goalieRole===null&&r.stats.points===r.stats.goals+r.stats.assists&&r.stats.goals<=r.stats.shots&&r.stats.powerPlayGoals<=r.stats.goals);
function build(raw,retained){
 assert.equal(raw.schemaVersion,1);assert.equal(raw.source,'SPORTSDATAVERSE_NHL_CURRENT_HISTORICAL');
 assert.deepEqual(raw.reports.map(r=>r.season),[2026,2027]);
 assert.equal(raw.reports[0].completedGames,1312);assert.ok(raw.reports[1].completedGames>=300);
 assert.ok(raw.reports.every(r=>r.teams===32&&r.assets.length===3&&r.assets.every(a=>/^[a-f0-9]{64}$/.test(a.sha256))));
 assert.ok(raw.rows.every(valid));assert.equal(raw.rows.length,raw.reports.reduce((n,r)=>n+r.rows,0));
 assert.equal(new Set(raw.rows.map(key)).size,raw.rows.length);
 assert.equal(new Set(raw.rows.map(r=>r.gameId)).size,raw.reports.reduce((n,r)=>n+r.completedGames,0));
 const overlap=compare(raw.rows,retained);assert.equal(overlap.exact,retained.length,'Opening data must reproduce exactly');
 const old=new Map(retained.map(r=>[key(r),r]));
 // Preserve official opening optional special-teams and venue fields; no imputation.
 const rows=raw.rows.map(r=>old.get(key(r))??{...r,powerPlaySeconds:null});
 return {...raw,rows,overlap,limitations:['Regular season only; shared NHL upstream, not independent corroboration.','Power-play time retained only where independently present in prior box archive.','Rows with unsupported or conflicting source counts withheld; no invented appearances.']};
}
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const opening=await loadNhlOpening();assert.equal(opening.data.rows.length,14617);assert.equal(opening.data.traitPeerArchive.status,'VERIFIED_PEER_ARCHIVE');
 const raw=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),q=build(raw,opening.data.rows);
 const asOf=new Date().toISOString().slice(0,10),current=q.rows.filter(r=>r.gameId.startsWith('202602')&&r.date<asOf);
 assert.ok(current.length>10000);const last=current.map(r=>r.date).sort().at(-1);assert.ok((Date.parse(asOf)-Date.parse(last))/86400000<=3);
 const brain=createBrain({NHL:{rows:q.rows,traitPeerArchive:opening.data.traitPeerArchive}}),candidates=[],diagnostics=[];
 for(const [role,goalieRole,stat] of [['SKATER',null,'hits'],['GOALIE','STARTER','saves'],['GOALIE','RELIEVER','saves']]){
  const by=new Map();for(const r of current)if(r.role===role&&(goalieRole===null||r.goalieRole===goalieRole)){const a=by.get(r.playerKey)??[];a.push(r);by.set(r.playerKey,a);}
  const list=[...by.values()].sort((a,b)=>b.length-a.length);let accepted;
  for(const a of list.slice(0,5)){
   const r=a.at(-1),req={sport:'NHL',playerKey:r.playerKey,role,stat,line:1.5,opponent:r.opp,...(goalieRole?{goalieRole}:{})},report=brain.research({...req,asOf});
   if(report.status==='UNAVAILABLE'||!report.report?.historicalReferences.length)continue;
   assert.equal(report.projection_enabled,false);assert.equal(report.calibrationVerified,false);assert.equal(report.marketLineVerified,false);
   assert.ok(report.details.deepDive.all.games>=a.length);
   if(goalieRole)assert.equal(report.goalieRole,goalieRole);
   const search=brain.search({sport:'NHL',query:r.playerKey,asOf});assert.ok(search.players.some(p=>p.playerKey===r.playerKey&&p.latestAppearanceDate>=r.date));
   candidates.push({id:goalieRole??role,...req});diagnostics.push({role,goalieRole,stat,playerKey:r.playerKey,currentSeasonGames:a.length,researchGames:report.details.deepDive.all.games});
   accepted=true;break;
  }
  assert.ok(accepted,'No accepted recent '+role+'/'+goalieRole+' research');
 }
 const scan=brain.scan({candidates,asOf});assert.equal(scan.status,'SCAN_PROCESSED');assert.equal(scan.counts.uniqueResearchExecutions,3);
 assert.equal(scan.projection_enabled,false);
 const text=JSON.stringify(q),out=process.argv[3];fs.mkdirSync(require('node:path').dirname(out),{recursive:true});fs.writeFileSync(out,text);
 console.log('NHL_CURRENT_HISTORICAL_PASS',JSON.stringify({rows:q.rows.length,currentSeasonRows:current.length,games:q.reports.map(r=>r.completedGames),lastDate:last,overlap:q.overlap,diagnostics,sourceRequestsDuringResearch:0,paidRequests:0,predictionsEnabled:false,sha256:crypto.createHash('sha256').update(text).digest('hex')}));
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
module.exports={build,valid};
