'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {loadCache}=require('./ncaab-current-cache-research.cjs');
const {createWorkspace}=require('./ncaab-research-workspace.cjs');
const {profiles}=require('./ncaab-history-foundation.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const key=r=>r.playerKey+'|'+r.gameId;
function compare(old,bulk){
 const index=new Map(bulk.rows.map(r=>[key(r),r])),games=new Map(bulk.games.map(g=>[g.id,g]));
 const q={oldGames:new Set(old.rows.map(r=>r.gameId)).size,matchedGames:0,oldRows:old.rows.length,matchedRows:0,identityConflicts:0,missingRows:0,matchedStats:0,valueConflicts:0,minuteConflicts:0,examples:[]};
 q.matchedGames=[...new Set(old.rows.map(r=>r.gameId))].filter(id=>games.has(id)).length;
 for(const r of old.rows){
  const b=index.get(key(r));if(!b){q.missingRows++;continue;}q.matchedRows++;
  if(['team','opponent','date','start'].some(k=>r[k]!==b[k])){q.identityConflicts++;if(q.examples.length<10)q.examples.push({gameId:r.gameId,playerKey:r.playerKey,kind:'IDENTITY',old:[r.team,r.opponent,r.date,r.start],bulk:[b.team,b.opponent,b.date,b.start]});continue;}
  if(Math.abs(r.minutes-b.minutes)>1/60+1e-7)q.minuteConflicts++;
  for(const stat of ['points','rebounds','assists','threes','steals','blocks','turnovers'])if(r[stat]===b[stat])q.matchedStats++;else{q.valueConflicts++;if(q.examples.length<10)q.examples.push({gameId:r.gameId,playerKey:r.playerKey,stat,old:r[stat],bulk:b[stat]});}
 }
 return q;
}
async function verify(file){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const bulk=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(bulk.schemaVersion,1);assert.equal(bulk.source,'SPORTSDATAVERSE_ESPN_NCAAB_PRIVATE');assert.equal(bulk.rows.length,bulk.coverage.reduce((n,c)=>n+c.rows,0));
 assert.equal(new Set(bulk.rows.map(key)).size,bulk.rows.length);assert.equal(new Set(bulk.games.map(g=>g.id)).size,bulk.games.length);
 const p=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(p.report.status,'BOUNDED_HISTORY_READY');assert.equal(p.report.requests,0);
 const c=loadCache({season:2027});
 const comparisons=[compare(p,bulk),compare(c,bulk)];console.log('NCAAB_BULK_OVERLAP',JSON.stringify(comparisons));
 for(const q of comparisons){assert.ok(q.oldGames>100&&q.matchedGames>=.94*q.oldGames&&q.matchedRows>=.94*q.oldRows,'BULK_OVERLAP_INSUFFICIENT');assert.equal(q.identityConflicts,0,'BULK_IDENTITY_CONFLICT');assert.ok(q.valueConflicts<=.005*(q.valueConflicts+q.matchedStats)&&q.minuteConflicts<=.02*q.matchedRows,'BULK_STAT_CONFLICT');}
 const w=createWorkspace({rows:bulk.rows,teamEvidence:new Map(bulk.teamEvidence)}),asOf=bulk.cutoff,byPlayer=new Map();for(const r of bulk.rows){const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}
 const candidates=[...byPlayer.values()].map(a=>a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId))).filter(a=>a.at(-1).date>='2026-12-01'&&a.filter(r=>r.date>='2026-08-01').length>=8&&a.some(r=>r.date<'2026-08-01')).sort((a,b)=>b.length-a.length);
 assert.ok(candidates.length>100);
 const results=[];
 for(const [stat,read] of Object.entries(NBA_STATS)){
  let accepted=false;
  for(const a of candidates.slice(0,25)){const last=a.at(-1),q={stat,playerKey:last.playerKey,opponent:last.opponent,line:Math.floor(a.slice(-10).reduce((s,r)=>s+read(r),0)/10)+.5,asOf},r=w.run(q);if(!r.report?.deepDive||r.report.deepDive.allHistory?.games===0)continue;
   assert.equal(r.projection_enabled,false);assert.equal(r.calibrationVerified,false);
   for(const method of ['deepDive','scenarios','traitMatch'])assert.deepEqual(w.run({...q,method}).detail,r.report[method]);
   const source=r.report.traitMatch.opponentGameContext?.sourceTeamContext?.all;
   assert.ok(source?.games>=5,'OPPONENT_SOURCE_HISTORY_MISSING');
   results.push({stat,playerKey:last.playerKey,depth:a.length,current:a.filter(r=>r.date>='2026-08-01').length,opponentSourceGames:source.games});accepted=true;break;
  }
  assert.ok(accepted,'NO_BULK_CASE:'+stat);
 }
 console.log('NCAAB_BULK_RESEARCH_PASS',JSON.stringify({comparisons,results,methods:33,requestsDuringResearch:0,projection_enabled:false,calibrationVerified:false}));
}
if(require.main===module)verify(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={compare};
