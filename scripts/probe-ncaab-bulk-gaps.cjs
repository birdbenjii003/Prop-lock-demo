'use strict';
// One direct free-summary attempt per missing team box. Never publish data or
// promote a source-only box without the same schedule, identity and team checks.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {normalize}=require('./ncaab-history-foundation.cjs'),{reconcile}=require('./ncaab-team-reconciliation.cjs');
const base='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=';
async function probe(g){
 try{
  const response=await fetch(base+g.id,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});
  if(!response.ok)return {gameId:g.id,status:'WITHHELD',reason:'HTTP_'+response.status};
  const reader=response.body.getReader();let bytes=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4_000_000){await reader.cancel();throw Error('BODY_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  const raw=JSON.parse(Buffer.concat(chunks).toString('utf8')),q=normalize(raw,g);
  if(q.status!=='NORMALIZED_BOX_SCORE')return {gameId:g.id,status:'WITHHELD',reason:q.reason??q.status};
  for(const c of raw.header.competitions[0].competitors)if(Number(c.score)!==g.scores[c.team.id])return {gameId:g.id,status:'WITHHELD',reason:'SCHEDULE_SCORE_CONFLICT'};
  if(q.periods!==g.periods)return {gameId:g.id,status:'WITHHELD',reason:'SCHEDULE_PERIOD_CONFLICT'};
  const evidence=reconcile(raw,q.rows);
  const required=['Points','Rebounds','Assists','Three Pointers Made','Steals','Blocks','Turnovers'];
  if(evidence.status!=='RECONCILED'||evidence.teams.some(t=>t.scoreConflict||required.some(stat=>t.checks[stat]?.source===null||t.checks[stat]?.source===undefined)))return {gameId:g.id,status:'WITHHELD',reason:'DIRECT_TEAM_BOX_INCOMPLETE',rows:q.rows.length};
  return {gameId:g.id,status:'RECOVERY_SOURCE_VALIDATED_NOT_PROMOTED',rows:q.rows.length};
 }catch(e){return {gameId:g.id,status:'WITHHELD',reason:String(e.message).slice(0,120)};}
}
async function main(file){
 const games=JSON.parse(fs.readFileSync(file,'utf8'));assert.deepEqual(games.map(g=>g.id).sort(),['401823003','401928625']);
 const results=[];for(const g of games)results.push(await probe(g));
 console.log('NCAAB_MISSING_TEAM_BOX_SOURCE_PROBE',JSON.stringify({results,requests:2,paidRequests:0}));
}
if(require.main===module)main(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
