'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateManifest,plan,candidateCoverage}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage15.cjs');
const manifest=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage15.json');
test('fourteen official LSU books, six prior and eight current',()=>{validateManifest(manifest);assert.throws(()=>validateManifest(manifest.slice(1)));assert.throws(()=>validateManifest(manifest.map((s,i)=>i?s:{...s,url:'https://example.com/assets/docs/fb/24stats/ls03.pdf'})));});
test('missing retained games consume no PDF requests',()=>{const p=plan({2024:{games:[]},2025:{games:[]}},{report:{reports:[]}});assert.equal(p.eligible.length,0);assert.equal(p.withheld.length,14);});
test('coverage counts fifth-prior eligible cases, distinct games and players only',()=>{const a=Array.from({length:7},(_,i)=>({date:'2024-09-0'+(i+1),gameId:String(i),team:'99',playerKey:'p'}));const r=candidateCoverage(a);assert.equal(r[0].cases,2);assert.equal(r[0].games,2);assert.equal(r[0].players,1);assert.equal(r[0].coverageReady,false);assert.equal(r[1].cases,0);assert.throws(()=>candidateCoverage([...a,a[0]]));});
