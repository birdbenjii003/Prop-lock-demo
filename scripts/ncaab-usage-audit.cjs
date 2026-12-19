'use strict';
const assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {createResearch}=require('./ncaab-research.cjs');
const {validShooting}=require('./ncaab-history-foundation.cjs');
function audit(rows){
 const byPlayer=new Map();let shotRows=0;for(const r of rows){assert.ok(validShooting(r));if(r.shooting)shotRows++;const a=byPlayer.get(r.playerKey)??[];a.push(r);byPlayer.set(r.playerKey,a);}
 const engine=createResearch(rows),summary={eligible:0,currentReady:0,recentReady:0,previousReady:0,opponentReady:0,changeReady:0};
 const check=(v,history)=>{assert.equal(v.games,history.length);const observed=history.filter(r=>r.shooting!==undefined);assert.equal(v.observedGames,observed.length);if(v.status==='OBSERVED_SHOOTING_VOLUME'){assert.ok(history.length>=5&&observed.length===history.length);assert.equal(v.attempts.fieldGoals,history.reduce((s,r)=>s+r.shooting.fgAttempts,0)/history.length);assert.equal(v.per40.threes,40*history.reduce((s,r)=>s+r.shooting.threeAttempts,0)/history.reduce((s,r)=>s+r.minutes,0));return true;}assert.equal(v.attempts,null);return false;};
 for(const a of byPlayer.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const target=a.at(-1),prior=a.filter(r=>r.date<target.date);if(!prior.length||prior.at(-1).team!==target.team)continue;
  let i=prior.length-1;while(i>0&&prior[i-1].team===target.team)i--;const current=prior.slice(i);if(current.length<5)continue;
  const q=engine.run({playerKey:target.playerKey,stat:'Points',line:0.5,asOf:target.date,opponent:target.opponent});assert.ok(q.deepDive);const v=q.deepDive.usage.shootingVolume;summary.eligible++;
  summary.currentReady+=Number(check(v.currentTeam,current));summary.recentReady+=Number(check(v.recent5,current.slice(-5)));summary.previousReady+=Number(check(v.previous5,current.slice(-10,-5)));summary.opponentReady+=Number(check(v.headToHead,current.filter(r=>r.opponent===target.opponent)));
  summary.changeReady+=Number(v.per40Change!==null);assert.equal(v.teamUsageRate,null);assert.equal(v.shotQuality,null);assert.equal(q.projection_enabled,false);
 }
 return {status:'NCAAB_OBSERVED_SHOOTING_VOLUME_AUDIT',rows:rows.length,shotRows,withheldShotRows:rows.length-shotRows,summary,productionEnabled:false,limitations:['Shot attempts and conversion only; not team possession share, confirmed rotation or shot quality.','Only cached chronological appearances; unreliable or missing optional evidence withheld.']};
}
async function main(){const {report,rows}=await batch({offline:true,target:448,dates:DENSE_DATES});assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);const q=audit(rows);assert.ok(q.shotRows>0&&q.summary.currentReady>0);console.log('NCAAB_USAGE_AUDIT',JSON.stringify({...q,requests:report.requests,games:report.completed}));}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});module.exports={audit};
