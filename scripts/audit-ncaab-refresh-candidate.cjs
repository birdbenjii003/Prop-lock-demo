'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {loadCurrent}=require('./ncaab-current-private-retained.cjs');
const {createWorkspace}=require('./ncaab-research-workspace.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const key=r=>r.playerKey+'|'+r.gameId;
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const prior=await loadCurrent(process.argv[2],process.argv[4],process.argv[5]),old=prior.data;
 const c=JSON.parse(fs.readFileSync(process.argv[3],'utf8')),oldIds=new Set(old.games.map(g=>g.id)),oldKeys=new Set(old.rows.map(key));
 assert.equal(c.source,'SPORTSDATAVERSE_ESPN_NCAAB_PRIVATE');assert.equal(oldIds.size,9057);assert.equal(oldKeys.size,187980);
 const newGames=c.games.filter(g=>!oldIds.has(g.id)),newIds=new Set(newGames.map(g=>g.id)),newRows=c.rows.filter(r=>newIds.has(r.gameId));
 assert.ok(newGames.every(g=>g.date>='2026-12-27'));assert.equal(newIds.size,newGames.length);
 const currentEvidence=new Map(c.teamEvidence),teamEvidence=new Map(old.teamEvidence);
 for(const g of newGames){const ev=currentEvidence.get(g.id);assert.equal(ev?.status,'RECONCILED');assert.equal(ev.date,g.date);assert.ok(ev.teams.length===2&&ev.teams.every(t=>!t.scoreConflict));teamEvidence.set(g.id,ev);}
 for(const r of newRows)assert.ok(!oldKeys.has(key(r)));
 const rows=[...old.rows,...newRows],games=[...old.games,...newGames];
 assert.equal(new Set(rows.map(key)).size,rows.length);assert.equal(new Set(rows.map(r=>r.gameId)).size,games.length);assert.equal(teamEvidence.size,games.length);
 const w=createWorkspace({rows,teamEvidence}),by=new Map();for(const r of rows){const a=by.get(r.playerKey)??[];a.push(r);by.set(r.playerKey,a);}
 const players=[...by.values()].map(a=>a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId))).filter(a=>a.at(-1).date>='2026-12-01'&&a.filter(r=>r.date>='2026-08-01').length>=8&&a.some(r=>r.date<'2026-08-01')).sort((a,b)=>Number(newIds.has(b.at(-1).gameId))-Number(newIds.has(a.at(-1).gameId))||b.length-a.length);
 assert.ok(players.length>100);
 let methods=0,newGameSelections=0;
 for(const [stat,read] of Object.entries(NBA_STATS)){
  let accepted=false;
  for(const a of players.slice(0,50)){const last=a.at(-1),q={stat,playerKey:last.playerKey,opponent:last.opponent,line:Math.floor(a.slice(-10).reduce((s,r)=>s+read(r),0)/10)+.5,asOf:c.cutoff},r=w.run(q);
   if(!r.report?.deepDive||r.report.deepDive.allHistory?.games===0)continue;
   if((r.report.traitMatch.opponentGameContext?.sourceTeamContext?.all?.games??0)<5)continue;
   assert.equal(r.projection_enabled,false);assert.equal(r.calibrationVerified,false);
   for(const method of ['deepDive','scenarios','traitMatch']){assert.deepEqual(w.run({...q,method}).detail,r.report[method]);methods++;}
   if(newIds.has(last.gameId))newGameSelections++;accepted=true;break;
  }
  assert.ok(accepted,'NO_REFRESH_RESEARCH:'+stat);
 }
 if(newGames.length)assert.ok(newGameSelections>0,'NO_NEW_GAME_RESEARCH');
 const bytes=JSON.stringify({rows,games,teamEvidence:[...teamEvidence]});
 if(process.argv[6])fs.writeFileSync(process.argv[6],bytes,{mode:0o600,flag:'wx'});
 const candidateDigest=crypto.createHash('sha256').update(bytes).digest('hex');
 console.log('NCAAB_REFRESH_CANDIDATE_PASS',JSON.stringify({priorGames:oldIds.size,priorRows:oldKeys.size,preservedCachedGames:935,preservedSchoolGames:2,preservedSchoolRows:48,newGames:newGames.length,newRows:newRows.length,combinedGames:games.length,combinedRows:rows.length,methods,newGameSelections,candidateDigest,paidRequests:0,promotionAllowed:false,predictionsEnabled:false}));
}
if(require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1;});
