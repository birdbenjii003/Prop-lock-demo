'use strict';
// Official school/conference totals manually cross-checked, not reconstructed
// from player sums. The ESPN player archive is independently digest-pinned.
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {NBA_STATS}=require('./nba-history-foundation');
const pin=require('../data/ncaab/two-game-school-team-recovery-v1.json');
const keys=['points','rebounds','assists','threes','steals','blocks','turnovers'];
function recovery(file,scheduleFile){
 const bytes=fs.readFileSync(file);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),pin.normalizedSha256,'NCAAB_GAP_RECOVERY_PIN_MISMATCH');
 const d=JSON.parse(bytes),schedule=JSON.parse(fs.readFileSync(scheduleFile,'utf8'));assert.equal(d.source,'ESPN_FINAL_SUMMARY_PARTIAL_TEAM_BOX');assert.equal(d.schemaVersion,1);assert.equal(d.cases.length,2);assert.equal(schedule.length,2);
 const rows=[],games=[],teamEvidence=new Map(),diagnostics=[];
 for(const p of pin.cases){
  const c=d.cases.find(x=>x.game.id===p.game.id),g=c?.game,s=schedule.find(x=>x.id===p.game.id);
  assert.deepEqual(g,p.game);assert.ok(s,'MISSING_PINNED_SCHEDULE_GAME');
  for(const k of ['id','date','start','home','away','status','periods','neutralSite','scores'])assert.deepEqual(g[k],s[k],'SCHEDULE_RECOVERY_CONFLICT:'+g.id+':'+k);
  assert.equal(c.rows.length,p.rows);assert.equal(new Set(c.rows.map(r=>r.playerKey)).size,p.rows);
  const teams=[];
  for(const t of [g.home,g.away]){
   const official=p.teams[t],own=c.rows.filter(r=>r.team===t);assert.ok(own.length>=5);
   assert.ok(own.every(r=>r.gameId===g.id&&r.date===g.date&&r.start===g.start&&r.completed===true&&r.opponent===(t===g.home?g.away:g.home)));
   assert.ok(Object.values(official).every(x=>Number.isSafeInteger(x)&&x>=0));
   const observed=Object.fromEntries(keys.map(k=>[k,own.reduce((n,r)=>n+r[k],0)]));
   const source={points:official.points,rebounds:official.rebounds,assists:official.assists,threes:official.threes,steals:official.steals,blocks:official.blocks,turnovers:official.totalTurnovers-official.teamOnlyTurnovers};
   assert.equal(source.points,g.scores[t]);
   for(const k of keys)assert.equal(observed[k],source[k]-(k==='rebounds'?official.teamOnlyRebounds:0),'SCHOOL_PLAYER_STAT_CONFLICT:'+g.id+':'+t+':'+k);
   const parts={'Points':['points'],'Rebounds':['rebounds'],'Assists':['assists'],'Three Pointers Made':['threes'],'Steals':['steals'],'Blocks':['blocks'],'Turnovers':['turnovers'],'Points + Rebounds + Assists':['points','rebounds','assists'],'Points + Rebounds':['points','rebounds'],'Points + Assists':['points','assists'],'Rebounds + Assists':['rebounds','assists']};
   const checks=Object.fromEntries(Object.entries(NBA_STATS).map(([stat,read])=>[stat,{status:parts[stat].every(k=>observed[k]===source[k])?'MATCH':'DIFFERENCE',observed:read(observed),source:read(source),sourceField:stat==='Turnovers'?'official total minus documented team-only turnovers':'official school/conference team box'}]));
   teams.push({team:t,scoreConflict:false,checks,schoolTeamOnlyRebounds:official.teamOnlyRebounds,schoolTeamOnlyTurnovers:official.teamOnlyTurnovers,schoolTotalTurnovers:official.totalTurnovers,sourceKind:'SCHOOL_CONFERENCE_BOX',sourceUrls:p.sources});
   diagnostics.push({gameId:g.id,team:t,playerRows:own.length,teamOnlyRebounds:official.teamOnlyRebounds,teamOnlyTurnovers:official.teamOnlyTurnovers});
  }
  rows.push(...c.rows);games.push(g);teamEvidence.set(g.id,{status:'RECONCILED',date:g.date,teams,sourceKind:'SCHOOL_CONFERENCE_BOX',sourceUrls:p.sources});
 }
 assert.equal(rows.length,48);assert.equal(teamEvidence.size,2);
 return {rows,games,teamEvidence,diagnostics};
}
function appendRecovery(base,extra){
 const ids=new Set(base.games.map(g=>g.id)),keys=new Set(base.rows.map(r=>r.playerKey+'|'+r.gameId)),teamEvidence=new Map(base.teamEvidence);
 for(const g of extra.games){assert.ok(!ids.has(g.id)&&!teamEvidence.has(g.id),'RECOVERY_GAME_DUPLICATE');ids.add(g.id);teamEvidence.set(g.id,extra.teamEvidence.get(g.id));}
 for(const r of extra.rows){const k=r.playerKey+'|'+r.gameId;assert.ok(ids.has(r.gameId)&&!keys.has(k),'RECOVERY_ROW_DUPLICATE');keys.add(k);}
 return {...base,rows:[...base.rows,...extra.rows],games:[...base.games,...extra.games],teamEvidence};
}
module.exports={recovery,appendRecovery};
