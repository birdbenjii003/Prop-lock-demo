'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {reconcileNonnegative,gameDiagnostic}=require('../scripts/prop-lock-ncaaf-turnover-reconciliation.cjs');
const g={id:'1',date:'2025-09-01',home:'1',away:'2'};
const row=(playerKey,team,stats)=>({playerKey,team,opponent:team==='1'?'2':'1',gameId:g.id,date:g.date,completed:true,stats});
const source={gameId:g.id,date:g.date,home:g.home,away:g.away,teams:{'1':{'Team fumbles lost':0,'Team interceptions thrown':0,'Team turnovers':0},'2':{'Team fumbles lost':0,'Team interceptions thrown':1,'Team turnovers':1}}};
test('missing aggregate, excess, unexplained counts are not reconciled',()=>{
 assert.equal(reconcileNonnegative([], 'Fumbles Lost',undefined).status,'TEAM_TOTAL_MISSING');
 assert.equal(reconcileNonnegative([row('x','1',{'Fumbles Lost':1})],'Fumbles Lost',0).status,'PLAYER_SUM_EXCEEDS_TEAM');
 assert.equal(reconcileNonnegative([], 'Fumbles Lost',1).status,'UNEXPLAINED_TEAM_TOTAL');
});
test('candidate-only reconciliation requires independent fields and positive role, never mutates stats',()=>{
 const rows=[row('a','1',{'Total Tackles':3}),row('b','1',{'Defensive Interceptions':1}),row('c','1',{'Carries':2}),row('d','1',{}),row('e','2',{'Interceptions':1})];
 const original=JSON.stringify(rows),a=gameDiagnostic(g,rows,source);
 assert.deepEqual(a.find(x=>x.team==='1'&&x.stat==='Defensive Interceptions').candidates.map(x=>x.playerKey),['a']);
 assert.deepEqual(a.find(x=>x.team==='1'&&x.stat==='Interception Yards').candidates.map(x=>x.playerKey),['a']);
 assert.deepEqual(a.find(x=>x.team==='1'&&x.stat==='Fumbles Lost').candidates.map(x=>x.playerKey),['c']);
 assert.equal(JSON.stringify(rows),original);
});
test('conflicting opponent totals and duplicate identity suppress candidates',()=>{
 const rows=[row('a','1',{'Total Tackles':3}),row('b','1',{'Defensive Interceptions':1}),row('e','2',{'Interceptions':0})];
 assert.equal(gameDiagnostic(g,rows,source).find(x=>x.team==='1'&&x.stat==='Defensive Interceptions').candidates.length,0);
 assert.throws(()=>gameDiagnostic(g,[...rows,rows[0]],source),/IDENTITY/);
});
