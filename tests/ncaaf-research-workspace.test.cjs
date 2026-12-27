'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWorkspace,METHOD_LABELS}=require('../scripts/ncaaf-research-workspace.cjs');
const rows=[],games=[];for(let i=0;i<10;i++){const date='2025-09-'+String(i+1).padStart(2,'0'),id=String(100+i);games.push({id,date,start:date+'T23:00:00Z',home:'1',away:'2'});for(let p=1;p<=12;p++){const team=p<=6?'1':'2';rows.push({sport:'NCAAF',provider:'ESPN',playerId:String(p),playerKey:'ncaaf:espn:'+p,name:p<=2?'Same Name':'Player '+p,gameId:id,date,start:date+'T23:00:00Z',team,opponent:team==='1'?'2':'1',completed:true,stats:{Carries:10,'Rushing Yards':p===1?-10:50,Receptions:2,'Receiving Yards':20,'Rushing + Receiving Yards':p===1?10:70}});}}
const w=createWorkspace({rows,games}),input={playerKey:'ncaaf:espn:1',stat:'Rushing Yards',line:0,asOf:'2025-09-11',opponent:'2'};
test('player search is exact identity or name, cutoff protected',()=>{const q=w.search({query:'same name',asOf:input.asOf});assert.equal(q.totalMatches,2);assert.equal(w.search({query:'1',asOf:input.asOf}).totalMatches,1);assert.equal(w.search({query:'1',asOf:'2025-09-01'}).totalMatches,0);assert.equal(q.players[0].currentTeamStatCounts.Carries,10);assert.equal(q.players[0].verifiedCurrentRoster,false);});
test('individual views match combined report and preserve negative stats',()=>{const q=w.run(input);assert.equal(q.report.deepDive.currentTeam.average,-10);assert.ok(q.report.historicalReferences.some(x=>x.value===-10&&x.relation==='BELOW'));assert.ok(q.report.conditionalReferences.some(x=>x.value===-10));assert.equal(q.report.evidenceDependence.combinedScore,null);assert.equal(q.projection_enabled,false);for(const [method,label] of Object.entries(METHOD_LABELS)){const v=w.run({...input,method});assert.deepEqual(v.detail,q.report[method]);assert.deepEqual(v.references,q.report.references.filter(r=>r.method===label));}});
test('invalid and sparse inputs explicitly withheld, not replaced by samples',()=>{assert.equal(w.run({...input,method:'predict'}).reason,'INVALID_METHOD');assert.equal(w.run({...input,playerKey:'ncaaf:espn:999'}).reason,'PLAYER_HISTORY_UNAVAILABLE');assert.equal(w.run({...input,customWorkload:{Carries:-1}}).reason,'INVALID_CUSTOM_WORKLOAD');const q=w.run({...input,asOf:'2025-09-03'});assert.equal(q.report.deepDive.currentTeam.average,null);assert.equal(q.report.conditionalReferences.length,0);assert.equal(q.report.traitMatch.peerSample.average,null);assert.equal(q.overProbability,null);assert.equal(createWorkspace({rows:[...rows,rows[0]],games}).search({query:'1',asOf:input.asOf}).reason,'DUPLICATE_APPEARANCE');});

test('verified defensive role context stays descriptive and cutoff safe',()=>{
 const {buildRoleEvidence}=require('../scripts/ncaaf-defensive-usage-context.cjs');
 const defense=rows.filter(r=>r.playerId==='1').map(r=>({...r,categories:['defensive'],stats:{'Total Tackles':5}}));
 const role=buildRoleEvidence({report:{contract:'ncaaf-school-participation-gamebook-v2'},matches:defense.map((r,i)=>({...r,participationRole:i===7?'substitute':'defense',positiveDefenseAction:true}))},{report:{contract:'ncaaf-utah-season-identity-v2'},proof:[]});
 const workspace=createWorkspace({rows:defense,games,defensiveRoleEvidence:role});
 const q=workspace.run({...input,stat:'Total Tackles',method:'deepDive',asOf:'2025-09-09'});
 assert.equal(q.detail.defensiveUsage.verifiedRoleGames,5);assert.equal(q.detail.defensiveUsage.starterGames,4);
 assert.equal(q.detail.defensiveUsage.history.at(-1).gameId,'107');assert.equal(q.detail.defensiveUsage.currentRoleVerified,false);
 assert.equal(q.detail.defensiveUsage.individualSnaps,null);assert.equal(q.detail.defensiveUsage.automaticAdjustment,null);assert.equal(q.projection_enabled,false);
 const missing=createWorkspace({rows:defense,games}).run({...input,stat:'Total Tackles',method:'deepDive'});
 assert.equal(missing.detail.defensiveUsage.verifiedRoleGames,0);assert.equal(missing.detail.defensiveUsage.unknownRoleGames,5);
 assert.equal(w.run({...input,method:'deepDive'}).detail.defensiveUsage,undefined);
});


test('all three defensive views share cutoff-safe role and opponent workload with no snap inference',()=>{
 const {buildRoleEvidence}=require('../scripts/ncaaf-defensive-usage-context.cjs');
 const defense=rows.filter(r=>r.playerId==='1').map(r=>({...r,categories:['defensive','interceptions'],stats:{'Total Tackles':5,'Defensive Interceptions':1}}));
 const role=buildRoleEvidence({report:{contract:'ncaaf-school-participation-gamebook-v2'},matches:defense.map(r=>({...r,participationRole:'defense'}))},{report:{contract:'ncaaf-utah-season-identity-v2'},proof:[]});
 const sourceEvidence=new Map(games.map(g=>[g.id,{gameId:g.id,date:g.date,home:g.home,away:g.away,teams:{'1':{'Team passing attempts':10,'Team rushing attempts':10},'2':{'Team passing attempts':30,'Team rushing attempts':40}}}]));
 const query={...input,stat:'Total Tackles',asOf:'2025-09-09'};
 const workspace=createWorkspace({rows:defense,games,sourceEvidence,defensiveRoleEvidence:role}),all=workspace.run(query);
 const ctx=all.report.deepDive.defensiveUsage;
 assert.equal(ctx.opponentWorkload.games,5);assert.equal(ctx.opponentWorkload.averageRecordedAttempts,70);
 assert.equal(ctx.opponentWorkload.history.at(-1).gameId,'107');
 assert.equal(ctx.individualSnapStatus,'INDEPENDENT_PLAYER_SNAP_SOURCE_UNAVAILABLE');
 assert.equal(ctx.individualSnaps,null);assert.equal(ctx.snapShare,null);assert.equal(ctx.automaticAdjustment,null);
 assert.ok(all.report.gaps.includes(ctx.individualSnapStatus));
 for(const method of Object.keys(METHOD_LABELS)){
  assert.deepEqual(all.report[method].defensiveUsage,ctx);
  assert.deepEqual(workspace.run({...query,method}).detail.defensiveUsage,ctx);
 }
 assert.equal(all.report.scenarios.workload.references.length,0);assert.equal(all.report.conditionalReferences.length,0);
 assert.equal(all.projection_enabled,false);assert.equal(all.report.evidenceDependence.combinedScore,null);
 assert.equal(workspace.run({...query,stat:'Defensive Interceptions',method:'deepDive'}).detail.defensiveUsage.verifiedRoleGames,5);
 // Missing, wrong opponent, malformed and unauthorized role evidence cannot be counted.
 sourceEvidence.delete('103');sourceEvidence.get('104').away='999';sourceEvidence.get('105').teams['2']['Team passing attempts']=-1;
 const invalid=createWorkspace({rows:defense,games,sourceEvidence,defensiveRoleEvidence:{status:'ROLE_CACHE_INVALID',roles:role.roles}}).run({...query,method:'scenarios'}).detail.defensiveUsage;
 assert.equal(invalid.verifiedRoleGames,0);assert.equal(invalid.unknownRoleGames,5);
 assert.equal(invalid.opponentWorkload.games,2);assert.equal(invalid.opponentWorkload.missingGames,3);assert.equal(invalid.opponentWorkload.averageRecordedAttempts,null);
 assert.equal(invalid.individualSnaps,null);
});
