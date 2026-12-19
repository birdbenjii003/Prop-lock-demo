'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {reconcile}=require('./ncaab-team-reconciliation.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
async function main(){
 const dir='.ncaab-cache',{report,rows}=await batch({dir,offline:true,target:448,dates:DENSE_DATES});
 assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);
 const games=new Map();for(const r of rows){const a=games.get(r.gameId)??[];a.push(r);games.set(r.gameId,a);}
 const results=Object.fromEntries(Object.keys(NBA_STATS).map(stat=>[stat,{matched:0,difference:0,sourceUnavailable:0}])),keys=new Set(),examples=[],invalid=[];
 let teamGames=0,scoreConflicts=0;
 for(const [id,rs] of games){
  const raw=JSON.parse(fs.readFileSync(path.join(dir,'game-'+id+'.json'),'utf8')),q=reconcile(raw,rs);
  if(q.status!=='RECONCILED'){invalid.push({gameId:id,reason:q.status});continue;}
  for(const t of q.teams){
   teamGames++;if(t.scoreConflict)scoreConflicts++;for(const k of t.sourceKeys)keys.add(k);
   for(const [stat,v] of Object.entries(t.checks)){const x=results[stat];if(v.status==='MATCH')x.matched++;else if(v.status==='DIFFERENCE'){x.difference++;if(examples.length<20)examples.push({gameId:id,team:t.team,stat,observed:v.observed,source:v.source});}else x.sourceUnavailable++;}
  }
 }
 for(const v of Object.values(results))assert.equal(v.matched+v.difference+v.sourceUnavailable,teamGames);
 console.log('NCAAB_TEAM_RECONCILIATION_AUDIT',JSON.stringify({games:games.size,teamGames,scoreConflicts,invalid,results,sourceKeys:[...keys].sort(),examples,requests:report.requests,productionEnabled:false,automaticAdjustment:false}));
 assert.equal(invalid.length,0);assert.equal(teamGames,games.size*2);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
