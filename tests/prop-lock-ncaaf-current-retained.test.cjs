'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loadCurrent,mergeCurrent}=require('../scripts/prop-lock-ncaaf-current-retained.cjs');
const g={id:'2',date:'2026-12-26',start:'2026-12-26T21:00:00Z',status:'FINAL',home:'3',away:'4'};
const row={playerId:'1',playerKey:'ncaaf:espn:1',gameId:g.id,date:g.date,start:g.start,team:g.home,opponent:g.away,completed:true};
const current={games:[g],rows:[row],sourceEvidence:new Map([[g.id,{gameId:g.id,date:g.date,home:g.home,away:g.away}]])};
const base={games:[{id:'1',date:'2025-12-26'}],rows:[{playerKey:row.playerKey,gameId:'1'}],sourceEvidence:new Map([['1',{old:true}]]),defensiveRoleEvidence:{roles:new Map()},schoolSnapEvidence:{rows:713}};
test('append only, keep every old evidence object',()=>{
 const m=mergeCurrent(base,current);assert.equal(m.rows.length,2);assert.equal(m.games.length,2);assert.equal(m.rows[0],base.rows[0]);assert.equal(m.sourceEvidence.get('1'),base.sourceEvidence.get('1'));assert.equal(m.schoolSnapEvidence,base.schoolSnapEvidence);assert.equal(m.defensiveRoleEvidence,base.defensiveRoleEvidence);assert.equal(base.rows.length,1);
});
test('duplicate game, duplicate row, wrong opponent, orphan and team evidence rejected',()=>{
 assert.throws(()=>mergeCurrent({...base,games:[g]},current),/DUPLICATE_CURRENT_GAME/);
 assert.throws(()=>mergeCurrent(base,{...current,rows:[row,row]}),/DUPLICATE_OR_ORPHAN/);
 assert.throws(()=>mergeCurrent(base,{...current,rows:[{...row,opponent:'7'}]}),/CURRENT_ROW_IDENTITY/);
 assert.throws(()=>mergeCurrent(base,{...current,rows:[{...row,gameId:'1'}]}),/DUPLICATE_OR_ORPHAN/);
 assert.throws(()=>mergeCurrent(base,{...current,sourceEvidence:new Map()}),/CURRENT_TEAM_EVIDENCE_MISMATCH/);
});
test('missing or altered private snapshot does not downgrade',()=>{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ncaaf-pin-'));try{const f=path.join(d,'current.json');assert.throws(()=>loadCurrent(f),/ENOENT/);fs.writeFileSync(f,'{}');assert.throws(()=>loadCurrent(f),/NORMALIZED_CURRENT_PIN_MISMATCH/);}finally{fs.rmSync(d,{recursive:true,force:true});}
});
