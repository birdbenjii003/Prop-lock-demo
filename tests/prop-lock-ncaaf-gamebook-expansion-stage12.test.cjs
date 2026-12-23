'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateManifest,plan}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage12.cjs');
const manifest=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage12.json');
test('eight remaining Florida FBS games in both seasons',()=>{validateManifest(manifest);assert.throws(()=>validateManifest(manifest.slice(1)));assert.throws(()=>validateManifest(manifest.map((s,i)=>i? s:{...s,url:'https://example.com/documents/download/2024/9/8/x.pdf'})));});
test('missing retained games consume no PDF requests',()=>{const p=plan({2024:{games:[]},2025:{games:[]}},{report:{reports:[]}});assert.equal(p.eligible.length,0);assert.equal(p.withheld.length,8);});
