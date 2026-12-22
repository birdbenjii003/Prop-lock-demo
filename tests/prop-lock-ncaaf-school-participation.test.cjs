'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{audit}=require('../scripts/prop-lock-ncaaf-school-participation.cjs');
function fixture(){
 const game={id:'1',date:'2025-11-15',home:'1',away:'2'},participants=[];
 for(const team of ['1','2'])for(const role of ['offense','defense'])for(let i=0;i<11;i++)participants.push({team,name:'Player '+role+i,role,jersey:String(i)});
 const p=participants[0],rows=[{gameId:'1',completed:true,team:'1',name:p.name,playerId:'10',stats:{Fumbles:0}}];
 const raw={header:{competitions:[{competitors:[{team:{id:'1'},score:'21'},{team:{id:'2'},score:'23'}]}]},boxscore:{players:[{team:{id:'1'},statistics:[{athletes:[{athlete:{id:'10',jersey:'0'}}]}]}]}};
 return {game,raw,rows,source:{date:game.date,scores:{1:21,2:23},participants}};
}
test('exact team/name and jersey are separate gates; missing stats never changed',()=>{const f=fixture(),before=JSON.stringify(f.rows),a=audit(f.game,f.raw,f.rows,f.source);assert.equal(a.jerseyMatches,1);assert.equal(a.matchedRareMissing.Fumbles,0);assert.equal(a.matchedRareMissing['Fumbles Lost'],1);assert.equal(JSON.stringify(f.rows),before);});
test('jersey mismatch and missing jersey stay withheld',()=>{const f=fixture();f.raw.boxscore.players[0].statistics[0].athletes[0].athlete.jersey='9';assert.equal(audit(f.game,f.raw,f.rows,f.source).jerseyConflicts,1);delete f.raw.boxscore.players[0].statistics[0].athletes[0].athlete.jersey;assert.equal(audit(f.game,f.raw,f.rows,f.source).jerseyUnavailable,1);});
test('conflicting score, duplicate participant, incomplete starters fail',()=>{const f=fixture();f.source.scores[1]=22;assert.throws(()=>audit(f.game,f.raw,f.rows,f.source),/SCORE_CONFLICT/);f.source.scores[1]=21;f.source.participants.push(f.source.participants[0]);assert.throws(()=>audit(f.game,f.raw,f.rows,f.source),/DUPLICATE/);f.source.participants.splice(0,2);assert.equal(audit(f.game,f.raw,f.rows,f.source).starterSlotsMissing,1);f.source.participants=f.source.participants.filter(p=>!(p.team==='1'&&p.role==='offense'));assert.throws(()=>audit(f.game,f.raw,f.rows,f.source),/STARTER_COVERAGE/);});
