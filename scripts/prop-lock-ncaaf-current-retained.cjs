'use strict';
// Reproduce the independently validated snapshot from three pinned free assets.
// Source is opened privately; neither raw nor normalized data are committed or cached.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const pin=require('../data/ncaaf/current-private-20261227-pin.json');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const read=file=>{
 assert.ok(fs.statSync(file).size<=100_000_000,'CURRENT_PRIVATE_FILE_TOO_LARGE');
 return fs.readFileSync(file);
};
const source='SPORTSDATAVERSE_ESPN_CFB_PRIVATE';
const attribution='Data: SportsDataverse (sportsdataverse.org), CC BY 4.0; upstream ESPN terms separately apply.';
function normalize(rawFile,out){
 const raw=JSON.parse(read(rawFile));
 assert.equal(raw.source,source);assert.equal(raw.attribution,attribution);assert.equal(raw.requests,6);
 const currentAssets=Object.fromEntries(Object.entries(pin.assets).filter(([k])=>k.endsWith('_2026.csv')));
 assert.deepEqual(raw.assets,currentAssets);assert.deepEqual(Object.keys(raw.seasons),['2026']);
 const c=require('./prop-lock-ncaaf-current-bulk.cjs').normalizeSeason(raw.seasons['2026'],2026,Date.parse('2026-12-28T00:00:00Z'));
 // Reconstruct exact validated serialization, preserving historical comparison provenance.
 const snapshot={schemaVersion:1,source,attribution,assets:pin.assets,rows:c.rows,games:c.games,sourceEvidence:[...c.sourceEvidence],coverage:c.report,overlap:pin.overlap};
 const bytes=JSON.stringify(snapshot);assert.equal(sha(bytes),pin.normalizedSha256,'NORMALIZED_CURRENT_PIN_MISMATCH');
 fs.writeFileSync(out,bytes,{mode:0o600});
 console.log('NCAAF_PRIVATE_CURRENT_PIN_PASS',JSON.stringify({games:c.games.length,rows:c.rows.length,normalizedSha256:sha(bytes),sourceRequests:6,paidRequests:0}));
}
function loadCurrent(file){
 const bytes=read(file);assert.equal(sha(bytes),pin.normalizedSha256,'NORMALIZED_CURRENT_PIN_MISMATCH');
 const s=JSON.parse(bytes);assert.equal(s.schemaVersion,1);assert.equal(s.source,source);
 assert.equal(s.coverage.year,2026);assert.equal(s.coverage.lastDate,'2026-12-26');
 assert.equal(s.games.length,948);assert.equal(s.rows.length,65157);
 const sourceEvidence=new Map(s.sourceEvidence);assert.equal(sourceEvidence.size,s.games.length);
 return {rows:s.rows,games:s.games,sourceEvidence};
}
function mergeCurrent(base,current){
 const games=new Map(base.games.map(g=>[g.id,g])),keys=new Set(base.rows.map(r=>r.playerKey+'|'+r.gameId));
 assert.equal(games.size,base.games.length);assert.equal(keys.size,base.rows.length);
 const sourceEvidence=new Map(base.sourceEvidence);
 for(const g of current.games){
  assert.ok(!games.has(g.id)&&!sourceEvidence.has(g.id),'DUPLICATE_CURRENT_GAME:'+g.id);
  assert.ok(g.date.startsWith('2026-')&&g.status==='FINAL'&&g.home!==g.away,'INVALID_CURRENT_GAME:'+g.id);
  const t=current.sourceEvidence.get(g.id);
  assert.ok(t&&t.gameId===g.id&&t.home===g.home&&t.away===g.away&&t.date===g.date,'CURRENT_TEAM_EVIDENCE_MISMATCH:'+g.id);
  games.set(g.id,g);sourceEvidence.set(g.id,t);
 }
 const currentIds=new Set(current.games.map(g=>g.id));
 assert.equal(current.sourceEvidence.size,currentIds.size);
 for(const r of current.rows){
  const k=r.playerKey+'|'+r.gameId,g=games.get(r.gameId);
  assert.ok(currentIds.has(r.gameId)&&!keys.has(k),'DUPLICATE_OR_ORPHAN_CURRENT_ROW:'+k);
  assert.ok(r.completed===true&&r.date===g.date&&r.start===g.start&&r.playerKey==='ncaaf:espn:'+r.playerId&&((r.team===g.home&&r.opponent===g.away)||(r.team===g.away&&r.opponent===g.home)),'CURRENT_ROW_IDENTITY_MISMATCH:'+k);
  keys.add(k);
 }
 return {...base,rows:[...base.rows,...current.rows],games:[...games.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)),sourceEvidence};
}
if(require.main===module)normalize(process.argv[2],process.argv[3]);
module.exports={loadCurrent,mergeCurrent};
