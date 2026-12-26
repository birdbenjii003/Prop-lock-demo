'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{parse,resolve}=require('../scripts/prop-lock-ncaaf-school-snap-chart-v1.cjs');
const source={year:2025,games:[['Virginia'],['Virginia Tech']]};
const fixture=(v='8')=>`2025 CLEMSON FOOTBALL
DEFENSIVE LINE #3 PARKER (DE) #8 LEWIS (DT)
Opponent Snaps Tack TFL Sack Snaps Tack TFL Sack
Virginia 12 2 0.0 0.0 DNP --- --- ---
Virginia Tech 8 1 0.0 0.0 7 1 0.0 0.0
TOTALS 20 3 0.0 0.0 7 1 0.0 0.0
PARTICIPATION
3 T.J. Parker, DE *12 ${v} ${12+Number(v)} 2-1 2-1
8 James Lewis, DT --- 7 7 1-0 1-0
* - start; ST - special teams only; Note: Numbers do not necessarily denote official plays, but rather non-special-team snaps;
`;
test('two school tables agree and opponent prefixes cannot collide',()=>{let q=parse(fixture(),source);assert.equal(q.records.length,3);assert.deepEqual(q.records.map(r=>r.snaps),[12,8,7]);assert.equal(q.records[1].gameIndex,1);assert.equal(q.records[0].name,'T.J. Parker');});
test('conflicting count withheld, no zero inferred',()=>{let q=parse(fixture('9'),source);assert.equal(q.records.length,2);assert.equal(q.diagnostics.SCHOOL_TWO_TABLE_SNAP_CONFLICT,1);assert.throws(()=>parse(fixture().replace('non-special-team snaps','unknown'),source),/SCHOOL_SCOPE/);});
test('exact game identity, independent verification and denominator withheld',()=>{
 const obs={jersey:3,name:'T.J. Parker',snaps:12,schoolTackles:2},g={id:'1',date:'2025-09-01'},row={team:'228',opponent:'2',gameId:'1',playerId:'9',playerKey:'ncaaf:espn:9',stats:{'Total Tackles':1}},id={team:'228',id:'9',names:new Set(['tjparker']),jerseys:new Set([3]),notPlayed:false};
 const q=resolve(obs,g,{},[row],()=>[id]);assert.equal(q.individualDefensiveSnaps,12);assert.equal(q.snapShare,null);assert.equal(q.officialTackleAgreement,false);assert.equal(q.independentSnapChartVerified,false);
 assert.equal(resolve(obs,g,{},[row],()=>[{...id,jerseys:new Set([4])}]).status,'ESPN_SAME_GAME_IDENTITY_WITHHELD');
 assert.equal(resolve(obs,g,{},[],()=>[id]).status,'NORMALIZED_APPEARANCE_MISSING');
});
test('stable season identity is shadow-only with two distinct normalized games and no contradiction',()=>{
 const {resolveSeason}=require('../scripts/prop-lock-ncaaf-school-snap-chart-v1.cjs'),r={name:'T.J. Parker',jersey:3,snaps:12},g={id:'3',date:'2025-10-01'},p={id:'9',team:'228',names:new Set(['tjparker']),jerseys:new Set([3]),normalized:true,notPlayed:false},season=[{...p,gameId:'1',date:'2025-09-01'},{...p,gameId:'2',date:'2025-09-10'}];
 assert.equal(resolveSeason(r,g,[],season).status,'SCHOOL_CHART_STABLE_SEASON_ID_SHADOW');assert.equal(resolveSeason(r,g,[],season).priorOnly,true);
 assert.equal(resolveSeason(r,g,[],[season[0],season[0]]).status,'INSUFFICIENT_EXACT_SEASON_PROOF');
 assert.equal(resolveSeason(r,g,[{...p,notPlayed:true}],season).status,'SAME_GAME_CONTRADICTION');
 assert.equal(resolveSeason(r,g,[],[...season,{...p,id:'10'}]).status,'SEASON_ID_AMBIGUOUS');
});
