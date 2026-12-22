'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateManifest,plan}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage9.cjs');
const manifest=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage9.json');
test('eight Tennessee official books, balanced seasons',()=>{validateManifest(manifest);assert.throws(()=>validateManifest(manifest.slice(1)));assert.throws(()=>validateManifest(manifest.map((s,i)=>i? s:{...s,url:'https://example.com/documents/download/2024/9/8/x.pdf'})));});
test('missing retained games consume no PDF requests',()=>{const p=plan({2024:{games:[]},2025:{games:[]}},{report:{reports:[]}});assert.equal(p.eligible.length,0);assert.equal(p.withheld.length,8);assert.ok(p.withheld.every(x=>x.reason==='GAME_NOT_RETAINED'));});
