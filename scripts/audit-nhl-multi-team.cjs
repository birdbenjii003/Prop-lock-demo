'use strict';
const assert=require('node:assert/strict');
const {schedule,collect,fields}=require('./nhl-history-foundation.cjs');
const {backtest}=require('./nhl-backtest.cjs');
const {run}=require('./nhl-research.cjs');
let requests=0;
async function get(path){
 if(++requests>27)throw Error('Request budget exceeded');
 const r=await fetch('https://api-web.nhle.com/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const reader=r.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Response limit');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
(async()=>{
 const clubs=['TOR','EDM','CAR'];
 const cohorts=[];for(const club of clubs)cohorts.push(schedule(await get('club-schedule-season/'+club+'/20252026')));
 const selected=new Map();for(const cohort of cohorts){let added=0;for(const g of cohort){if(selected.has(g.gameId))continue;selected.set(g.gameId,g);if(++added===8)break;}assert.equal(added,8);}
 const games=[...selected.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId-b.gameId);
 assert.equal(games.length,24);
 const x=await collect(games,{load:g=>get('gamecenter/'+g.gameId+'/boxscore'),limit:24});
 const reasons={};for(const r of x.withheld)reasons[r.reason]=(reasons[r.reason]||0)+1;
 console.log('NHL_HISTORY_AUDIT',JSON.stringify({requests,games:x.completed.length,partialGames:x.partial,teams:x.teamsCovered,skaters:x.rows.filter(r=>r.role==='SKATER').length,goalies:x.rows.filter(r=>r.role==='GOALIE').length,playerDepth:x.playerDepth,withheld:reasons,failures:x.failures,fields,seasonCompletenessVerified:false}));
 assert.equal(x.failures.length,0,'Unexpected rejected game');
 assert.equal(x.completed.length+x.partial.length,24,'Incomplete real game sample');
 assert.ok(x.partial.every(id=>id===2025020307),'Unexpected partial game');
 assert.ok(x.partial.length<=1);
 if(x.partial.length){assert.ok(x.withheld.some(r=>r.gameId===2025020307&&r.playerId===8479361&&r.reason==='DOCUMENTED_OWN_GOAL_SOURCE_CONFLICT'));assert.ok(!x.rows.some(r=>r.gameId==='2025020307'&&r.playerId===8479361));}
 console.log('NHL_PARTIAL_COVERAGE_AUDIT',JSON.stringify({fullyAccepted:x.completed.length,partial:x.partial,missing:x.missing}));
 assert.ok(x.playerDepth[5]>0);
 assert.ok(x.rows.every(r=>r.stats&&r.seconds>0));
 const groups=new Map();
 for(const row of x.rows){const key=row.playerKey+':'+row.role;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(row);}
 const cases=[];
 for(const role of ['SKATER','GOALIE']){
  const sample=[...groups.values()].filter(a=>a[0].role===role).sort((a,b)=>b.length-a.length)[0];
  assert.ok(sample&&sample.length>=5,'Insufficient actual player history for '+role);
  for(const stat of fields[role]){
   const o={playerKey:sample[0].playerKey,role,stat,line:sample.reduce((n,r)=>n+r.stats[stat],0)/sample.length,asOf:'2026-07-01',opponent:sample.at(-1).opp,goalieRole:role==='GOALIE'?'STARTER':null};
   const report=run(x.rows,o);
   assert.ok(report.deepDive&&report.scenarios&&report.traitMatch);
   assert.equal(report.projection_enabled,false);
   assert.equal(report.overProbability,null);
   assert.equal(report.deepDive.all.above+report.deepDive.all.below+report.deepDive.all.equal,report.deepDive.all.games);
   cases.push({role,stat,history:report.deepDive.status,scenario:report.scenarios.status,trait:report.traitMatch.status,games:report.deepDive.all.games,hockey:report.hockey});
  }
 }
 console.log('NHL_RESEARCH_AUDIT',JSON.stringify({cases,requests}));
 assert.equal(cases.length,11);
 assert.ok(cases.every(c=>c.hockey&&c.hockey.adjustment===null));
 console.log('NHL_HOCKEY_CONTEXT_AUDIT',JSON.stringify({powerPlayRows:x.rows.filter(r=>r.powerPlaySeconds!==null).length,skaterRows:x.rows.filter(r=>r.role==='SKATER').length,peerAccepted:cases.filter(c=>c.trait==='DESCRIPTIVE_PEER_MATCH').length,opponentCoverage:cases.map(c=>({stat:c.stat,games:c.hockey.opponent.games}))}));
 const b=backtest(x.rows);
 assert.equal(Object.keys(b.results).length,11);
 assert.ok(Object.values(b.results).some(v=>v.cases>0));
 console.log('NHL_WALK_FORWARD_AUDIT',JSON.stringify(b));
 assert.ok(requests<=27);
 assert.ok(x.teamsCovered>=3);
 console.log('NHL_MULTI_TEAM_AUDIT',JSON.stringify({clubs,uniqueGames:games.length,teamsCovered:x.teamsCovered,requests,seasonCompletenessVerified:false}));
})().catch(e=>{console.error(e);process.exitCode=1;});
