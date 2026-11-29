'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ctx=vm.createContext({});
for(const file of ['injury-research-lookup.js','injury-research-view.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),ctx);
const data=[2023,2024,2025].map(y=>JSON.parse(fs.readFileSync(path.join(__dirname,'../data/injury-research/injury-'+y+'.json'),'utf8')));
const rows=data.flatMap(p=>p.comparisons);
const profile=id=>({playerKey:'id:'+id,source:'imported',sport:'NFL'});
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const render=(p=profile(rows[0].player_id),payloads=data,source='hosted')=>ctx.injuryResearchView(p,payloads,source,esc);
test('all real players render their own metrics',()=>{
 const ids=new Set(rows.map(r=>r.player_id));assert.equal(ids.size,58);
 let total=0;
 for(const id of ids){
  const html=render(profile(id));
  const expected=rows.filter(r=>r.player_id===id);
  assert.equal((html.match(/<tr><td>/g)||[]).length,expected.length);
  for(const r of expected)assert.ok(html.includes(r.teammate_id));
  total+=expected.length;
 }
 assert.equal(total,426);
});
test('unavailable data is explicit',()=>assert.match(render(undefined,[]),/archive unavailable or invalid/));
test('no evidence is distinct from missing archive',()=>assert.match(render(profile('00-0000000')),/No eligible historical comparisons/));
test('unverified sources and demo profiles blocked',()=>{
 for(const [p,s] of [[profile(rows[0].player_id),'unverified'],[{...profile(rows[0].player_id),source:'demo'},'hosted'],[{...profile(rows[0].player_id),sport:'NBA'},'hosted'],[{...profile(rows[0].player_id),playerKey:'name:example'},'hosted']])assert.match(render(p,data,s),/Requires a hosted NFL profile/);
});
test('invalid payload does not expose comparisons',()=>{
 const bad=structuredClone(data);bad[0].projection_enabled=true;
 assert.doesNotMatch(render(undefined,bad),/<table>/);
});
test('historical limitations always visible',()=>{
 const html=render();
 assert.match(html,/not confirmed game-day inactive/);
 assert.match(html,/projection adjustments are disabled/);
 assert.match(html,/not independently verified team totals/);
});
test('actual conflict and uncertainty labels visible',()=>{
 for(const status of ['context_disagreement','single_game_sensitive','stable_raw_context_insufficient']){
  const row=rows.find(r=>r.reliability===status);assert.ok(row);
  const label=ctx.injuryResearchLookup(data,row.player_id).rows.find(r=>r.reliability===status).evidence_label;
  assert.ok(render(profile(row.player_id)).includes(label));
 }
});
test('share units distinguish percentage points',()=>{
 const row=rows.find(r=>r.metric==='snap_share');assert.ok(row);
 const html=render(profile(row.player_id));assert.match(html,/ pp/);assert.match(html,/%/);
});
test('source assets unchanged by rendering',()=>{
 const before=JSON.stringify(data);render();assert.equal(JSON.stringify(data),before);
});
