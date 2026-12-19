'use strict';
const assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {historicalScript}=require('./ncaab-game-script.cjs');
async function main(){
 const {report,rows,teamEvidence}=await batch({offline:true,target:448,dates:DENSE_DATES});
 assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);
 const games=new Map(),players=new Map();
 for(const r of rows){const a=games.get(r.gameId)??[];a.push(r);games.set(r.gameId,a);const p=players.get(r.playerKey)??[];p.push(r);players.set(r.playerKey,p);}
 const counts={regulation:0,overtime:0,close:0,moderate:0,lopsided:0,unknownMargin:0};
 for(const [id,rs] of games){assert.equal(new Set(rs.map(r=>r.gamePeriods)).size,1);const periods=rs[0].gamePeriods;assert.ok(periods>=2&&periods<=12);counts[periods===2?'regulation':'overtime']++;
  const teams=[...new Set(rs.map(r=>r.team))];assert.equal(teams.length,2);const a=rs.filter(r=>r.team===teams[0]),b=rs.filter(r=>r.team===teams[1]);assert.equal(new Set(a.map(r=>r.finalMargin)).size,1);assert.equal(new Set(b.map(r=>r.finalMargin)).size,1);
  const m=a[0].finalMargin;if(m===null){assert.equal(b[0].finalMargin,null);counts.unknownMargin++;continue;}
  assert.equal(m,-b[0].finalMargin);const evidence=teamEvidence.get(id);assert.equal(evidence.status,'RECONCILED');const src=team=>evidence.teams.find(t=>t.team===team).checks.Points.source;assert.equal(m,src(teams[0])-src(teams[1]));counts[Math.abs(m)<=5?'close':Math.abs(m)>=15?'lopsided':'moderate']++;
 }
 const playerSamples={regulation:0,overtime:0,close:0,moderate:0,lopsided:0,largeWin:0,largeLoss:0};
 for(const a of players.values()){a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const t=a.at(-1),prior=a.filter(r=>r.date<t.date);let i=prior.length;while(i>0&&prior[i-1].team===t.team)i--;const q=historicalScript(prior.slice(i),rs=>({games:rs.length}));for(const k of Object.keys(playerSamples)){const x=q.overtime[k]??q.margin[k];if(x.games>=5)playerSamples[k]++;}}
 assert.equal(counts.regulation+counts.overtime,games.size);assert.equal(counts.close+counts.moderate+counts.lopsided+counts.unknownMargin,games.size);
 console.log('NCAAB_GAME_SCRIPT_AUDIT',JSON.stringify({games:games.size,counts,playerSamples,requests:report.requests,productionEnabled:false}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
