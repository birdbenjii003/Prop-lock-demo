'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const manifest=require('../data/nhl/trait-peer-2025-manifest.json');
const {fields}=require('./nhl-history-foundation.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const date=x=>typeof x==='string'&&/^202[45]-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function valid(r){
 return r?.sport==='NHL'&&Number.isSafeInteger(r.playerId)&&r.playerId>0&&r.playerKey==='nhl:'+r.playerId&&/^202402\d{4}$/.test(r.gameId)&&date(r.date)&&id(r.team)&&id(r.opp)&&r.team!==r.opp&&typeof r.name==='string'&&r.name.trim()&&Number.isInteger(r.seconds)&&r.seconds>0&&r.seconds<=3900&&fields[r.role]?.every(k=>Number.isSafeInteger(r.stats?.[k])&&r.stats[k]>=0)&&(r.role==='GOALIE'?r.position==='G'&&['STARTER','RELIEVER'].includes(r.goalieRole)&&r.stats.saves+r.stats.goalsAgainst===r.stats.shotsAgainst:['C','L','R','D'].includes(r.position)&&r.goalieRole===null&&r.stats.points===r.stats.goals+r.stats.assists&&r.stats.goals<=r.stats.shots&&r.stats.powerPlayGoals<=r.stats.goals);
}
function verifyArchive(d,m=manifest){
 assert.equal(d.schemaVersion,m.schemaVersion);assert.equal(d.source,m.source);assert.equal(d.season,m.season);assert.deepEqual(d.assets,m.assets);
 assert.ok(Array.isArray(d.rows)&&d.rows.length===m.rows&&d.rows.every(valid),'ARCHIVE_ROW_VALIDATION_FAILED');
 assert.equal(new Set(d.rows.map(r=>r.playerKey+':'+r.gameId)).size,m.rows,'ARCHIVE_DUPLICATE_IDENTITY');
 assert.equal(new Set(d.rows.map(r=>r.gameId)).size,m.games);assert.equal(new Set(d.rows.map(r=>r.team)).size,32);
 assert.equal(d.rows.filter(r=>r.role==='SKATER').length,m.skaterRows);assert.equal(d.rows.filter(r=>r.role==='GOALIE').length,m.goalieRows);
 return d.rows;
}
function loadPeerArchive(file=process.env.NHL_TRAIT_PEER_FILE||'.nhl-peer-history/2025.json'){
 if(!fs.existsSync(file))return {status:'UNAVAILABLE',reason:'NHL_PRIOR_PEER_ARCHIVE_NOT_RETAINED'};
 try{
  const st=fs.statSync(file);assert.ok(st.isFile()&&st.size<50000000);
  const raw=fs.readFileSync(file);
  assert.match(manifest.normalizedSha256??'',/^[a-f0-9]{64}$/,'ARCHIVE_DIGEST_NOT_PINNED');
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),manifest.normalizedSha256,'ARCHIVE_DIGEST_MISMATCH');
  const rows=verifyArchive(JSON.parse(raw.toString('utf8')));
  return {status:'VERIFIED_PEER_ARCHIVE',rows,source:manifest.source,season:manifest.season,attribution:manifest.attribution,games:manifest.games};
 }catch(e){return {status:'UNAVAILABLE',reason:'NHL_PRIOR_PEER_ARCHIVE_VALIDATION_FAILED'};}
}
module.exports={loadPeerArchive,verifyArchive,valid};
