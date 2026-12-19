'use strict';
const assert=require('node:assert/strict');
const {batch,DENSE_DATES}=require('./ncaab-history-cache.cjs');
const {calendarInfo,calendarSplits}=require('./ncaab-calendar-context.cjs');
const {buildOpponentIndex,opponentContext}=require('./ncaab-opponent-context.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
async function main(){
 const {report,rows,teamEvidence}=await batch({offline:true,target:448,dates:DENSE_DATES});
 assert.equal(report.status,'BOUNDED_HISTORY_READY');assert.equal(report.requests,0);
 const rowCounts={daytime:0,evening:0,unknownTime:0,neutral:0,nonNeutral:0,unknownVenue:0},players=new Map();
 for(const r of rows){const x=calendarInfo(r.date,r.start);assert.ok(x.weekday);rowCounts[x.timeBucket??'unknownTime']++;rowCounts[r.neutralSite===true?'neutral':r.neutralSite===false?'nonNeutral':'unknownVenue']++;const list=players.get(r.playerKey)??[];list.push(r);players.set(r.playerKey,list);}
 const playerSamples={daytime:0,evening:0,neutral:0};for(const a of players.values()){
  a.sort((x,y)=>x.date.localeCompare(y.date)||x.gameId.localeCompare(y.gameId));const t=a.at(-1),prior=a.filter(r=>r.date<t.date);let i=prior.length;while(i>0&&prior[i-1].team===t.team)i--;const q=calendarSplits(prior.slice(i),rs=>({games:rs.length}));for(const k of ['daytime','evening'])if(q.dayNight[k].games>=5)playerSamples[k]++;if(q.verifiedVenue.neutral.games>=5)playerSamples.neutral++;
 }
 const index=buildOpponentIndex(rows,teamEvidence),teamSamples={daytime:0,evening:0,neutral:0};
 for(const [team,gs] of index){for(const stat of Object.keys(NBA_STATS)){const q=opponentContext(index,team,stat,'2026-01-27').sourceTeamContext.calendar;assert.equal(q.dayNight.daytime.totalCandidateGames+q.dayNight.evening.totalCandidateGames,q.dayNight.knownGames);assert.ok(q.dayNight.knownGames<=gs.length);if(stat==='Points'){for(const k of ['daytime','evening'])if(q.dayNight[k].games>=5)teamSamples[k]++;if(q.verifiedVenue.neutral.games>=5)teamSamples.neutral++;}}}
 console.log('NCAAB_CALENDAR_CONTEXT_AUDIT',JSON.stringify({rows:rows.length,rowCounts,playerSamples,teamSamples,requests:report.requests,productionEnabled:false,timezone:'America/New_York'}));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
