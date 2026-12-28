'use strict';
// Only the 32 explicitly audited, source-pinned NHL cases may supplement the immutable base.
const assert=require('node:assert/strict');
const manifest=require('../data/nhl/goalie-gap-event-recovery-v1.json');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const key=r=>r.gameId+':'+r.playerId;
const byKey=new Map(manifest.entries.map(e=>[key(e),e]));
const sameStats=(a,b)=>a&&b&&['saves','shotsAgainst','goalsAgainst'].every(k=>a[k]===b[k]);
function validateEntry(e){
 assert.match(e.gameId,/^202[56]02\d{4}$/);assert.ok(Number.isSafeInteger(e.playerId)&&e.playerId>0);
 assert.match(e.team,/^[1-9]\d*$/);assert.match(e.opp,/^[1-9]\d*$/);assert.notEqual(e.team,e.opp);
 assert.match(e.date,/^\d{4}-\d\d-\d\d$/);assert.ok(e.name.trim());assert.ok(['home','away'].includes(e.venueSide));
 assert.ok(Number.isInteger(e.seconds)&&e.seconds>0&&e.seconds<=3900);assert.equal(e.goalieRole,'STARTER');
 for(const s of [e.stats,e.originalStats])assert.ok(['saves','shotsAgainst','goalsAgainst'].every(k=>Number.isSafeInteger(s[k])&&s[k]>=0));
 assert.ok(hex(e.eventSha256));assert.equal(e.eventSaves,e.stats.saves);assert.equal(e.eventGoals,e.stats.goalsAgainst);
 const extra=e.stats.saves+e.stats.goalsAgainst-e.stats.shotsAgainst;
 assert.ok([0,1].includes(extra));assert.ok(e.stats.shotsAgainst>=e.stats.saves);
 if(extra===1)assert.ok(Number.isSafeInteger(e.nonShotGoalEventId)&&e.nonShotGoalEventId>0);else assert.equal(e.nonShotGoalEventId,null);
 if(e.disposition==='UPDATED_OFFICIAL_BOX_AND_EVENTS'){assert.ok(hex(e.boxSha256));assert.ok(!sameStats(e.stats,e.originalStats));}
 else {assert.equal(e.disposition,'RETAINED_BOX_AND_EVENTS_EXPLAIN_NON_SHOT_GOAL');assert.equal(e.boxSha256,null);assert.ok(sameStats(e.stats,e.originalStats));assert.equal(extra,1);}
 return extra;
}
function normalized(e){
 return {sport:'NHL',playerKey:'nhl:'+e.playerId,playerId:e.playerId,name:e.name,role:'GOALIE',position:'G',goalieRole:e.goalieRole,gameId:e.gameId,date:e.date,team:e.team,opp:e.opp,venueSide:e.venueSide,seconds:e.seconds,powerPlaySeconds:null,stats:{...e.stats},goalieEventRecovery:{disposition:e.disposition,nonShotGoalEventId:e.nonShotGoalEventId,eventSha256:e.eventSha256,boxSha256:e.boxSha256,originalStats:{...e.originalStats},marketSettlementVerified:false}};
}
function verifiedRecovery(r){
 const e=byKey.get(key(r));if(!e)return false;
 const q=normalized(e),m=r.goalieEventRecovery,n=q.goalieEventRecovery;
 return r.sport===q.sport&&r.playerKey===q.playerKey&&r.playerId===q.playerId&&r.role===q.role&&r.position===q.position&&r.goalieRole===q.goalieRole&&r.gameId===q.gameId&&r.date===q.date&&r.team===q.team&&r.opp===q.opp&&r.venueSide===q.venueSide&&r.seconds===q.seconds&&r.name===q.name&&sameStats(r.stats,q.stats)&&m?.disposition===n.disposition&&m.nonShotGoalEventId===n.nonShotGoalEventId&&m.eventSha256===n.eventSha256&&m.boxSha256===n.boxSha256&&sameStats(m.originalStats,n.originalStats)&&m.marketSettlementVerified===false;
}
function apply(q,baseManifest){
 assert.equal(manifest.schemaVersion,1);assert.equal(manifest.baseArchiveSha256,baseManifest.normalizedSha256);
 assert.equal(byKey.size,32);assert.equal(manifest.entries.length,32);assert.equal(manifest.entries.reduce((n,e)=>n+validateEntry(e),0),31);
 assert.equal(manifest.entries.filter(e=>e.boxSha256!==null).length,2);
 const baseKeys=new Set(q.rows.map(key)),baseGame=new Map();for(const r of q.rows){if(r.role!=='SKATER')continue;const k=r.gameId+':'+r.team;const prev=baseGame.get(k);if(prev)assert.equal(prev.date,r.date);else baseGame.set(k,r);}
 const recovered=[];
 for(const report of q.reports){
  for(const gap of report.roleGaps){
   assert.equal(gap.withheld.length,1);const e=byKey.get(gap.gameId+':'+gap.withheld[0].playerId);
   assert.ok(e,'UNMATCHED_PINNED_GAP');assert.equal(e.team,gap.team);assert.ok(!baseKeys.has(key(e)),'RECOVERY_OVERWRITE');
   const same=baseGame.get(e.gameId+':'+e.team),other=baseGame.get(e.gameId+':'+e.opp);
   assert.ok(same&&other);assert.equal(same.date,e.date);assert.equal(same.opp,e.opp);assert.equal(same.venueSide,e.venueSide);assert.equal(other.opp,e.team);
   const row=normalized(e);assert.ok(verifiedRecovery(row));recovered.push(row);
  }
 }
 assert.equal(recovered.length,32);assert.equal(new Set(recovered.map(key)).size,32);
 const rows=[...q.rows,...recovered].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId)||a.playerKey.localeCompare(b.playerKey));
 const seasons=baseManifest.seasons.map(s=>{const n=recovered.filter(r=>r.gameId.startsWith(String(s.season-1)+'02')).length;assert.equal(n,s.missingTeamRoleSlots);return {...s,rows:s.rows+n,baseRows:s.rows,originalMissingTeamRoleSlots:s.missingTeamRoleSlots,missingTeamRoleSlots:0,recoveredGoalieRows:n};});
 return {rows,seasons,recovered,sourceEvidence:{status:'ALL_PINNED_GOALIE_GAPS_RECONCILED',recovered:32,nonShotGoals:31,updatedOfficialBoxes:2,sourceRun:manifest.sourceRun,marketSettlementVerified:false,limitations:manifest.limitations}};
}
module.exports={apply,verifiedRecovery,normalized,validateEntry,manifest};
