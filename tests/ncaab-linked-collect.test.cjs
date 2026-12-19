'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {selectMatchup,planExposures,baselinePackage}=require('../scripts/ncaab-linked-collect.cjs');
const game=(id,day,home,away)=>({id:String(id),date:'2026-12-'+String(day).padStart(2,'0'),start:'2026-12-'+String(day).padStart(2,'0')+'T20:00:00Z',home,away});
test('prioritizes a matchup with both teams covered; does not count future games',()=>{
 const events=[{gameId:'100',home:'1',away:'2',start:'a'},{gameId:'101',home:'3',away:'4',start:'b'}];
 assert.equal(selectMatchup(events,[game(1,1,'3','5'),game(2,2,'4','6'),game(3,20,'1','2')],'2026-12-19').gameId,'101');
});
test('opponent exposure selection prefers already linked peer baselines',()=>{
 const exp=[game(10,15,'1','2'),game(11,16,'1','3')],prior=[game(1,1,'2','4'),game(2,2,'2','5'),game(3,17,'3','4')];
 const p=planExposures(exp,'1',prior,'2026-12-19');
 assert.equal(p[0].peerTeam,'2');assert.equal(p[0].cachedBaseline,2);assert.equal(p[1].cachedBaseline,0);
});
test('five date-exclusive peer baselines, exact game dedup, cost based on cached evidence',()=>{
 const exposure={game:game(20,15,'1','2'),peerTeam:'2'};
 const games=[game(30,16,'2','3'),game(29,15,'2','4'),...Array.from({length:5},(_,i)=>game(i+1,14-i,'2','5'))];
 const s={status:'TEAM_SCHEDULE_OBSERVED',games};
 const p=baselinePackage(s,exposure,new Set(['20','1','2']));assert.equal(p.games.length,6);assert.equal(p.missing,3);
 assert.equal(baselinePackage({...s,games:games.slice(0,4)},exposure,new Set()),null);
});
