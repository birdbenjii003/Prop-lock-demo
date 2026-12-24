'use strict';
// One bounded, public NHL Stats request; compare with existing official box scores.
// Not a production result adapter, no guessed identities or zero-filled appearances.
const fs=require('node:fs'),path=require('node:path');
const {mergeSchedules,collectBatch}=require('./nhl-history-cache.cjs');
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const season=20252026,limit=500;
function sourceUrl(){
 const u=new URL('https://api.nhle.com/stats/rest/en/goalie/summary');
 u.search=new URLSearchParams({isAggregate:'false',isGame:'true',start:'0',limit:String(limit),sort:JSON.stringify([{property:'gameId',direction:'ASC'},{property:'playerId',direction:'ASC'}]),factCayenneExp:'gamesPlayed=1 and gamesStarted=0',cayenneExp:'seasonId='+season+' and gameTypeId=2'}).toString();
 return u;
}
function inspect(x,retained,selectedGames){
 if(!Array.isArray(x?.data)||!Number.isSafeInteger(x.total)||x.total<0||x.data.length>limit||x.total<x.data.length)throw Error('RELIEF_SOURCE_SCHEMA');
 const official=new Map(retained.filter(r=>r.role==='GOALIE').map(r=>[r.gameId+'|'+r.playerId,r]));
 const saved=new Set(selectedGames.map(g=>g.gameId)),seen=new Set(),issues={},comparisons={matched:0,exactCounts:0,roleConflicts:0,statConflicts:0,unmatchedCached:0},rows=[];
 const fail=k=>issues[k]=(issues[k]??0)+1;
 for(const v of x.data){
  if(!Number.isSafeInteger(v.gameId)||String(v.gameId).slice(0,6)!=='202502'||!Number.isSafeInteger(v.playerId)||v.playerId<=0){fail('NO_EXACT_GAME_PLAYER_ID');continue;}
  const k=v.gameId+'|'+v.playerId;
  if(seen.has(k)){fail('DUPLICATE_GAME_PLAYER');continue;}seen.add(k);
  if(v.gamesPlayed!==1||v.gamesStarted!==0){fail('SOURCE_FILTER_NOT_RELIEVER');continue;}
  if(!['saves','shotsAgainst','goalsAgainst'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)||v.saves+v.goalsAgainst!==v.shotsAgainst){fail('SOURCE_STAT_CONFLICT');continue;}
  rows.push(v);
  if(!saved.has(v.gameId))continue;
  const prior=official.get(k);
  if(!prior){comparisons.unmatchedCached++;continue;}
  comparisons.matched++;
  if(prior.goalieRole!=='RELIEVER'){comparisons.roleConflicts++;continue;}
  if(['saves','shotsAgainst','goalsAgainst'].every(k=>prior.stats[k]===v[k]))comparisons.exactCounts++;
  else comparisons.statConflicts++;
 }
 const expected=retained.filter(r=>r.role==='GOALIE'&&r.goalieRole==='RELIEVER');
 return {contract:'nhl-relief-goalie-source-probe-v1',total:x.total,received:x.data.length,validRows:rows.length,completePage:x.total===x.data.length,sourceKeys:[...new Set(x.data.flatMap(r=>Object.keys(r)))].sort(),sampleDate:x.data[0]?.gameDate??null,sampleTeam:x.data[0]?.teamAbbrevs??x.data[0]?.teamAbbrev??null,sampleOpponent:x.data[0]?.opponentTeamAbbrev??x.data[0]?.opponentTeamAbbrevs??null,sampleTimeOnIce:x.data[0]?.timeOnIce??null,issues,comparisons,retainedReliefRows:expected.length,retainedReliefMissing:expected.filter(r=>!seen.has(r.gameId+'|'+r.playerId)).length,uniquePlayers:new Set(rows.map(r=>r.playerId)).size,uniqueGames:new Set(rows.map(r=>r.gameId)).size,verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,oddsRequests:0};
}
async function run(){
 const dir='.nhl-cache',names=fs.readdirSync(dir);
 const read=n=>JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'));
 const all=mergeSchedules(names.filter(n=>/^schedule-[A-Z]+\.json$/.test(n)).map(read));
 const games=all.filter(g=>names.includes('game-'+g.gameId+'.json')).slice(0,384);
 if(games.length<300)throw Error('RETAINED_NHL_CACHE_TOO_SMALL');
 const cache=new Map(games.map(g=>[g.gameId,read('game-'+g.gameId+'.json')]));
 const retained=await collectBatch(games,cache,()=>{throw Error('NO_BOX_DOWNLOAD');},0,true);
 if(retained.failures.length||retained.completed.length+retained.partial.length!==games.length)throw Error('RETAINED_NHL_SCOPE_CONFLICT');
 const b=buildCases('NHL',{rows:retained.rows}),cases=b.cases.filter(x=>x.role==='GOALIE:RELIEVER'),baseline={games:games.length,observations:retained.rows.filter(r=>r.role==='GOALIE'&&r.goalieRole==='RELIEVER').length,eligibleCases:cases.length,calibrationCases:cases.filter(x=>x.phase==='CALIBRATION').length,holdoutCases:cases.filter(x=>x.phase==='HOLDOUT').length,scopes:evaluate(cases)};
 console.log('NHL_RELIEF_BASELINE',JSON.stringify(baseline));
 const response=await fetch(sourceUrl(),{redirect:'error',signal:AbortSignal.timeout(25000)});
 if(!response.ok){console.log('NHL_RELIEF_SOURCE_PROBE',JSON.stringify({status:'SOURCE_HTTP_UNAVAILABLE',httpStatus:response.status,requests:1,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false}));return;}
 const bytes=await response.text();if(Buffer.byteLength(bytes)>2000000)throw Error('RESPONSE_LIMIT');
 const raw=JSON.parse(bytes),report=inspect(raw,retained.rows,games);
 fs.mkdirSync('.nhl-relief-evidence',{recursive:true});fs.writeFileSync('.nhl-relief-evidence/probe-v1.json',JSON.stringify({raw,report,baseline}));
 console.log('NHL_RELIEF_SOURCE_PROBE',JSON.stringify({...report,requests:1}));
}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={inspect,sourceUrl};
