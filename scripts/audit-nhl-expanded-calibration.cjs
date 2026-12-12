'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {mergeSchedules,select,collectBatch}=require('./nhl-history-cache.cjs');
const {audit:weightingAudit}=require('./nhl-deep-dive-weighting.cjs');
const {conflictReasons,pendingReasons,fields}=require('./nhl-history-foundation.cjs');
const {backtest}=require('./nhl-backtest.cjs');
const clubs='ANA BOS BUF CAR CBJ CGY CHI COL DAL DET EDM FLA LAK MIN MTL NJD NSH NYI NYR OTT PHI PIT SEA SJS STL TBL TOR UTA VAN VGK WPG WSH'.split(' ');
function gate(games,x,target=192){
 assert.ok([192,384].includes(target),'Unsupported target');
 assert.equal(games.length,target,'Incomplete selected schedule');
 assert.equal(x.requests,0,'Offline audit must not fetch');
 assert.equal(x.failures.length,0,'Rejected cached games');
 assert.equal(x.completed.length+x.partial.length,target,'Incomplete cached sample');
 assert.equal(new Set([...x.completed,...x.partial]).size,target);
 const selected=new Set(games.map(g=>g.gameId));
 assert.ok([...x.completed,...x.partial].every(id=>selected.has(id)),'Unexpected game identity');
 assert.equal(x.teamsCovered,32,'Incomplete team representation');
 assert.ok(x.withheld.every(r=>['NO_ICE_TIME',...conflictReasons,...pendingReasons].includes(r.reason)),'Unexpected withheld row');
}
async function main(){
 const target=Number(process.env.NHL_HISTORY_TARGET||192);
 assert.ok([192,384].includes(target));
 const dir=process.env.NHL_CACHE_DIR||'.nhl-cache';
 const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
 const games=select(mergeSchedules(clubs.map(c=>read('schedule-'+c+'.json'))),target);
 const cache=new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')]));
 const x=await collectBatch(games,cache,async()=>{throw Error('Offline fetch prohibited');},0,true);
 gate(games,x,target);
 const excluded=x.withheld.filter(r=>r.reason!=='NO_ICE_TIME');
 const excludedKeys=new Set(excluded.map(r=>String(r.gameId)+':'+r.playerId));
 assert.ok(x.rows.every(r=>!excludedKeys.has(r.gameId+':'+r.playerId)),'Quarantined record admitted');
 assert.ok(excluded.every(r=>x.partial.includes(r.gameId)),'Untracked exclusion');
 console.log('NHL_CALIBRATION_INPUT',JSON.stringify({target,excluded,exploratoryOnly:true,completed:x.completed.length,partial:x.partial,reused:x.reused,requests:x.requests,teams:x.teamsCovered,rows:x.rows.length,playerDepth:x.playerDepth}));
 console.log('NHL_DEEP_DIVE_WEIGHTING_AUDIT',JSON.stringify(weightingAudit(x.rows,fields)));
 if(process.env.NHL_WEIGHTING_ONLY==='true')return;
 const b=backtest(x.rows);
 assert.equal(Object.keys(b.results).length,11);
 assert.equal(Object.keys(b.intervalEvaluation).length,11);
 assert.ok(Object.values(b.results).every(v=>v.cases>0),'Missing stat test cases');
 for(const m of Object.values(b.intervalEvaluation))for(const e of Object.values(m))assert.equal(e.productionEnabled,false);
 console.log('NHL_EXPANDED_CALIBRATION_AUDIT',JSON.stringify(b));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={gate};
