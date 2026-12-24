'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {overlay}=require('../scripts/prop-lock-ncaaf-school-shadow-benchmark.cjs');
const r={gameId:'1',team:'1',playerKey:'ncaaf:espn:42',date:'2024-09-01',stats:{'Total Tackles':3,'Defensive Interceptions':1}};
const c={gameId:r.gameId,team:r.team,playerKey:r.playerKey,date:r.date,interceptions:1,interceptionYards:0};
test('shadow exact values only, no archive mutation',()=>{const q=overlay([r],[c],()=>true);assert.equal(q.selected,1);assert.equal(q.rows[0].stats['Interception Yards'],0);assert.equal(Object.hasOwn(r.stats,'Interception Yards'),false);});
test('stat and identity conflict fail closed',()=>{assert.throws(()=>overlay([r],[{...c,interceptions:0}],()=>true),/SHADOW_STAT_CONFLICT/);assert.throws(()=>overlay([r],[{...c,team:'2'}],()=>true),/SHADOW_ARCHIVE_IDENTITY_MISSING/);});
test('unselected rows do not supply rare-stat outcomes',()=>{assert.deepEqual(overlay([r],[c],()=>false).rows[0].stats,{'Total Tackles':3});});
