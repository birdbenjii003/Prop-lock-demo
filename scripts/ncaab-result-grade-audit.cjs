'use strict';
const assert=require('node:assert/strict');
const {createResultGrader}=require('./ncaab-result-grade.cjs');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
// Fixed synthetic lines, not actual historical offers or a prediction backtest.
const lines={'Points':10,'Rebounds':4,'Assists':3,'Three Pointers Made':1,'Steals':1,'Blocks':1,'Turnovers':2,'Points + Rebounds + Assists':16,'Points + Rebounds':14,'Points + Assists':13,'Rebounds + Assists':7};
function audit(rows){
 assert.ok(rows.length>0);
 const {grade}=createResultGrader(rows);
 const stats=Object.fromEntries(Object.keys(lines).map(k=>[k,{OVER:0,UNDER:0,PUSH:0,cases:0}]));
 for(const r of rows){
  const expected={'Points':r.points,'Rebounds':r.rebounds,'Assists':r.assists,'Three Pointers Made':r.threes,'Steals':r.steals,'Blocks':r.blocks,'Turnovers':r.turnovers,'Points + Rebounds + Assists':r.points+r.rebounds+r.assists,'Points + Rebounds':r.points+r.rebounds,'Points + Assists':r.points+r.assists,'Rebounds + Assists':r.rebounds+r.assists};
  for(const [stat,base] of Object.entries(lines))for(const line of [base,base+.5]){
   const g=grade({sport:'NCAAB',playerKey:r.playerKey,gameId:r.gameId,team:r.team,opponent:r.opponent,stat,line,start:r.start,recordedAt:new Date(Date.parse(r.start)-3600000).toISOString(),source:'SYNTHETIC_AUDIT'});
   assert.equal(g.status,'OBSERVED_RESULT');assert.equal(g.value,expected[stat]);assert.equal(g.comparison,expected[stat]>line?'OVER':expected[stat]<line?'UNDER':'PUSH');
   assert.equal(g.verifiedMarket,false);assert.equal(g.settlement,false);stats[stat][g.comparison]++;stats[stat].cases++;
  }
 }
 for(const s of Object.values(stats))assert.equal(s.cases,rows.length*2);
 return {status:'SYNTHETIC_LINE_RESULT_COMPARISON_VALIDATED',appearances:rows.length,games:new Set(rows.map(r=>r.gameId)).size,comparisons:rows.length*22,stats,verifiedMarket:false,verifiedCaptureTime:false,settlement:false,calibrationReady:false,productionEnabled:false};
}
async function main(){const q=await batch({offline:true,target:512,dates:DENSE_DATES});assert.equal(q.report.status,'BOUNDED_HISTORY_READY');assert.equal(q.report.completed,512);assert.equal(q.report.requests,0);console.log('NCAAB_RESULT_GRADE_AUDIT',JSON.stringify({...audit(q.rows),requests:q.report.requests}));}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={audit};
