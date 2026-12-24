'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {participation,eventSchema}=require('../scripts/prop-lock-ncaaf-gamebook-participation-v1.cjs');
function fixture(){
 const g={id:'1',date:'2024-09-07',home:'1',away:'2'},sources=[],rows=[],candidates=[];
 const raw={header:{competitions:[{competitors:[{team:{id:'1'},score:'21'},{team:{id:'2'},score:'7'}]}]},boxscore:{players:[]}};
 for(const team of ['1','2']){
  const athletes=[];
  for(const role of ['offense','defense'])for(let i=0;i<11;i++){
   const name='Player '+team+' '+role+' '+i,jersey=String(i+1+(role==='defense'?20:0)),id=String(Number(team)*100+(role==='defense'?20:0)+i);
   sources.push({team,name,jersey,role});athletes.push({athlete:{id,displayName:name,jersey}});
   const r={gameId:'1',date:g.date,team,playerId:id,playerKey:id,name,completed:true,categories:['defensive'],stats:{'Total Tackles':1}};rows.push(r);
   if(role==='defense')candidates.push({gameId:'1',date:g.date,team,playerKey:id,interceptions:0,interceptionYards:0,defensiveRecoveries:0});
  }
  raw.boxscore.players.push({team:{id:team},statistics:[{athletes}]});
 }
 return {g,raw,rows,candidates,s:{gameId:'1',date:g.date,scores:{'1':21,'2':7},participants:sources,substitutesComplete:false}};
}
test('exact same-game starters match candidate records, not missing outcomes',()=>{const {g,raw,rows,candidates,s}=fixture(),q=participation(g,raw,rows,candidates,s);assert.equal(q.counts.defensiveStarterCandidates,22);assert.equal(q.counts.starterExactIds,44);assert.equal(q.counts.substitutesComplete,false);assert.equal(q.matches.length,22);});
test('same name with wrong jersey remains unmapped; incomplete starters rejected',()=>{const {g,raw,rows,candidates,s}=fixture();s.participants[11].jersey='99';let q=participation(g,raw,rows,candidates,s);assert.equal(q.counts.defensiveStarterCandidates,21);assert.equal(q.withheld.SAME_GAME_JERSEY_CONFLICT,1);s.participants.pop();assert.throws(()=>participation(g,raw,rows,candidates,s),/STARTER_COUNT_CONFLICT/);});
test('event schema counts unique event IDs and structured witnesses without inferring outcomes',()=>{const x={id:'p',text:'fumble recovered',participants:[{athlete:{id:'1'}}]};assert.deepEqual(eventSchema({plays:[x],drives:{previous:[{plays:[x]}]}}),{plays:1,fumbles:1,recoveryText:1,structuredParticipants:1});});
