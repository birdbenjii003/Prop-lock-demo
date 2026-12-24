'use strict';
const fs=require('node:fs'),path=require('node:path');
const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs');
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const key=r=>r.gameId+'|'+r.playerId;
function compare(rows,old){
 const m=new Map(rows.map(r=>[key(r),r]));if(m.size!==rows.length)throw Error('DUPLICATE_BULK_PLAYER_GAME');
 const relief=old.filter(r=>r.role==='GOALIE'&&r.goalieRole==='RELIEVER'),counts={retainedReliefRows:relief.length,exact:0,missing:0,conflicts:0};
 for(const x of relief){const r=m.get(key(x));if(!r){counts.missing++;continue;}
 if(['date','team','opp','seconds','goalieRole'].every(k=>r[k]===x[k])&&['saves','shotsAgainst','goalsAgainst'].every(k=>r.stats[k]===x.stats[k]))counts.exact++;else counts.conflicts++;}
 return counts;
}
async function run(){
 const q=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),dir='.nhl-cache',names=fs.readdirSync(dir),read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 const games=mergeSchedules(names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n)).map(read)).filter(g=>names.includes('game-'+g.gameId+'.json')).slice(0,384);
 if(games.length!==384)throw Error('RETAINED_384_GAME_CACHE_REQUIRED');
 const c=new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')])),x=await collectBatch(games,c,()=>{throw Error('FETCH_PROHIBITED');},0,true);
 if(x.failures.length||x.completed.length+x.partial.length!==games.length)throw Error('RETAINED_CACHE_CONFLICT');
 const comparison=compare(q.rows,x.rows),sourceOverlapReady=comparison.retainedReliefRows>=30&&comparison.exact===comparison.retainedReliefRows&&comparison.conflicts===0;
 const b=sourceOverlapReady?buildCases('NHL',{rows:q.rows}):null,cases=b?.cases.filter(x=>x.role==='GOALIE:RELIEVER')??[],scopes=b?evaluate(cases):[];
 const report={contract:'nhl-relief-bulk-evidence-v2',source:q.source,seasons:q.reports,validSeasons:q.reports.filter(x=>x.matchedBoxGames>0).length,matchedGames:q.reports.reduce((n,x)=>n+(x.matchedBoxGames??0),0),reliefRows:q.reports.reduce((n,x)=>n+(x.reliefRows??0),0),withinSeasonFivePriorCountUpperBound:q.reports.reduce((n,x)=>n+(x.fivePriorUpperBoundBeforeDateAndGapGates??0),0),comparison,sourceOverlapReady,eligibleReliefStatCases:cases.length,coverage: ['CALIBRATION','HOLDOUT'].map(phase=>{const a=cases.filter(x=>x.phase===phase&&x.stat==='saves');return {phase,cases:a.length,games:new Set(a.map(x=>x.game)).size,players:new Set(a.map(x=>x.playerKey)).size}}),scopes,measuredScopes:scopes.filter(x=>x.metrics).length,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,paidRequests:0,archiveDownloads:34,limitations:['Same upstream NHL source, not independent prospective evidence.','Regular-season goalie-only isolated benchmark; no synthetic estimate or change to thresholds.']};
 console.log('NHL_RELIEF_BULK_EVIDENCE',JSON.stringify(report));fs.mkdirSync('.nhl-relief-evidence',{recursive:true});fs.writeFileSync('.nhl-relief-evidence/bulk-v2.json',JSON.stringify(report));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});module.exports={compare};
