'use strict';
// Shadow comparison: identical as-of date, target history, opponent and thresholds;
// only earlier peer history changes. Never publish this as a calibrated model.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs');
const {candidates}=require('./nhl-final-research-readiness.cjs');
const {traitMatch}=require('./nhl-research.cjs');
const {matchupTime}=require('./nhl-trait-matchup-time.cjs');
const scopes=[['SKATER',null,'hits'],['SKATER',null,'blockedShots'],['SKATER',null,'penaltyMinutes'],['GOALIE','STARTER','saves'],['GOALIE','STARTER','shotsAgainst'],['GOALIE','STARTER','goalsAgainst']];
const key=r=>r.playerKey+':'+r.gameId,order=(a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId);
function compare(archive,retained){
 const by=new Map(archive.map(r=>[key(r),r]));assert.equal(by.size,archive.length,'duplicate archive rows');
 const b={exact:0,missing:0,identityConflicts:0,valueConflicts:0,examples:[]};
 for(const r of retained){
  const a=by.get(key(r));let reason;
  if(!a){b.missing++;reason='MISSING';}
  else if(['role','date','team','opp','position','goalieRole'].some(k=>(a[k]??null)!==(r[k]??null))){b.identityConflicts++;reason='IDENTITY';}
  else if(a.seconds!==r.seconds||Object.keys(r.stats).some(k=>a.stats[k]!==r.stats[k])){b.valueConflicts++;reason='VALUE';}
  else b.exact++;
  if(reason&&b.examples.length<10)b.examples.push({game:r.gameId,player:r.playerKey,reason});
 }
 return b;
}
function diagnostics(own,rows,opts){
 const peers=new Map();
 for(const r of rows)if(r.role===opts.role&&r.playerKey!==opts.playerKey&&r.date<opts.asOf&&(opts.goalieRole===null||r.goalieRole===opts.goalieRole)){
  const a=peers.get(r.playerKey)??[];a.push(r);peers.set(r.playerKey,a);
 }
 for(const a of peers.values())a.sort(order);
 const legacy=traitMatch(own,peers,opts.role,opts.stat,opts.line,opts.opponent);
 const rich=matchupTime(own,rows,opts),diag=rich.diagnostics;
 assert.equal(rich.productionEnabled,false);assert.equal(rich.adjustment,null);assert.equal(rich.probability,null);
 assert.ok(rich.matches.every(r=>r.date<opts.asOf));
 const counts=s=>s?{appearances:s.appearances,players:s.players,games:s.games,status:s.status}:null;
 return {legacy:{status:legacy.status,appearances:legacy.sample?.games??0,players:legacy.players??0,games:legacy.uniqueGames??0},strict:counts(rich.sample),broaderCombined:counts(rich.broader?.combinedSample),diagnostics:diag};
}
function audit(retained,prior){
 const dates=[...new Set(retained.map(r=>r.date))].sort(),asOf=dates.at(-1);
 assert.ok(prior.every(r=>r.date<dates[0]),'Prior source overlaps opening dates');
 assert.equal(new Set([...retained,...prior].map(key)).size,retained.length+prior.length,'Duplicate player-game evidence');
 // The added source does not publish comparable PP time; remove that optional metric
 // on BOTH sides for a fair source-common sensitivity test, not a production change.
 const withoutPP=r=>({...r,powerPlaySeconds:null});
 const past=retained.filter(r=>r.date<asOf).map(withoutPP),expanded=[...prior.map(withoutPP),...past];
 const results={};
 for(const [role,goalieRole,stat] of scopes){
  const c=candidates(retained,asOf,role,goalieRole)[0];assert.ok(c);
  const own=c.stint.map(withoutPP),opts={role,goalieRole,stat,playerKey:c.last.playerKey,opponent:c.last.opp,asOf,line:Math.floor(c.requested.reduce((s,r)=>s+r.stats[stat],0)/c.requested.length)+.5};
  const original=diagnostics(own,past,opts),withPrior=diagnostics(own,expanded,opts);
  results[[role,goalieRole,stat].filter(Boolean).join(':')]={target:opts.playerKey,opponent:opts.opponent,targetGames:own.length,original,expanded:withPrior};
 }
 return {asOf,results,productionEnabled:false,calibrationVerified:false,paidRequests:0,limitations:['Source-common sensitivity audit omits optional power-play time in both cohorts.','Same target prior profile, opponent, date and matching thresholds; no independent accuracy test.','Added source shares NHL upstream; not independent statistical evidence.','Expanded records are shadow-only; no canonical outcomes or research references promoted.']};
}
async function main(){
 const q=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),dir='.nhl-cache',names=fs.readdirSync(dir),read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 assert.equal(q.reports.length,2);assert.ok(q.reports.every(r=>r.skater.games===1312&&r.goalie.matchedBoxGames===1312));
 const games=mergeSchedules(names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n)).map(read)).slice(0,384);assert.equal(games.length,384);
 const x=await collectBatch(games,new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')])),()=>{throw Error('FETCH_PROHIBITED');},0,true);
 assert.equal(x.requests,0);assert.equal(x.completed.length+x.partial.length,384);assert.equal(x.failures.length,0);
 const current=q.rows.filter(r=>r.gameId.startsWith('202502')),prior=q.rows.filter(r=>r.gameId.startsWith('202402'));
 const overlap=compare(current,x.rows);
 console.log('NHL_TRAIT_DEPTH_OVERLAP',JSON.stringify(overlap));
 // Shadow only: tolerate at most 0.5% source revisions/missing, never an identity conflict.
 // No current-season archive rows are admitted to the expanded sample.
 assert.equal(overlap.identityConflicts,0);assert.ok(overlap.exact>=x.rows.length*.995,'Sufficient verified overlap required');
 const r={...audit(x.rows,prior),overlap,priorRows:prior.length,sourceReports:q.reports,sourceRequests:Number(process.env.NHL_TRAIT_SOURCE_REQUESTS??0)};
 console.log('NHL_TRAIT_HISTORY_DEPTH',JSON.stringify(r));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={audit,compare,diagnostics};
