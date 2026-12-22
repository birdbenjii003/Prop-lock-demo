'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {transfer,validateSeason,expand,TARGET,MAX_NEW}=require('../scripts/prop-lock-ncaaf-season-transfer.cjs');
function season(year,offset=0){
 const games=[],rows=[];
 for(let w=0;w<12;w++){const date=new Date(Date.UTC(year,8,1)+w*7*86400000).toISOString().slice(0,10);
  for(let j=1;j<=6;j++){const id=String(year*10000+w*10+j),home=String(j),away=String(j+20);games.push({id,date,home,away});
   for(let p=1;p<=5;p++){const playerId=String(j*10+p);rows.push({sport:'NCAAF',provider:'ESPN',playerId,playerKey:'ncaaf:espn:'+playerId,name:'Fixture '+playerId,gameId:id,date,team:home,opponent:away,completed:true,stats:{Carries:10,'Rushing Yards':50+w+offset}});}
  }
 }
 return {games,rows};
}
test('distinct season calibration uses 2024 only and 2025 evaluation, no historical identity mixing',()=>{
 const a=season(2024),b=season(2025,5),r=transfer(a,b);
 assert.equal(r.priorGames,72);assert.equal(r.currentGames,72);assert.equal(r.measuredScopes,2);assert.equal(r.calibrationVerified,false);
 const yards=r.results.find(x=>x.stat==='Rushing Yards');assert.ok(yards.metrics);const changed=structuredClone(b),last=changed.games.at(-1).date;
 for(const row of changed.rows)if(row.date===last)row.stats['Rushing Yards']=500;
 const next=transfer(a,changed).results.find(x=>x.stat==='Rushing Yards');
 assert.equal(next.metrics.intervalWidth,yards.metrics.intervalWidth);assert.deepEqual(next.metrics.reliability.map(x=>x.probability),yards.metrics.reliability.map(x=>x.probability));assert.notEqual(next.metrics.baselineMAE,yards.metrics.baselineMAE);
});
test('cross-season dates, duplicate games and conflicting player teams fail closed',()=>{
 const a=season(2024),b=season(2025);assert.throws(()=>transfer(b,a),/SEASON_GAME_IDENTITY_CONFLICT/);
 const c=structuredClone(b);c.games[0].id=a.games[0].id;c.rows.filter(r=>r.gameId===b.games[0].id).forEach(r=>r.gameId=c.games[0].id);assert.throws(()=>transfer(a,c),/CROSS_SEASON_DUPLICATE_GAME/);
 b.rows[0].opponent='999';assert.throws(()=>validateSeason(b,2025),/SEASON_PLAYER_IDENTITY_CONFLICT/);
});
test('seed is bounded and protects the original season archive',async()=>{
 assert.equal(TARGET,158);assert.equal(MAX_NEW,96);await assert.rejects(expand({dir:'.ncaaf-source-cache'}),/CURRENT_SEASON_ARCHIVE_PROTECTED/);
});
test('second expansion has a bounded fixed target and requires the verified first stage',()=>{
 const {stagePlan}=require('../scripts/prop-lock-ncaaf-season-transfer.cjs');
 assert.deepEqual(stagePlan(2),{target:251,minimumBefore:155,minimumAfter:230});
 assert.equal(stagePlan(2).target-stagePlan(2).minimumBefore,MAX_NEW);
 assert.throws(()=>stagePlan(3),/INVALID_EXPANSION_STAGE/);
});
test('coverage diagnostics distinguish prior-season shortfalls from later-season shortfalls',()=>{
 const r=transfer(season(2024),season(2025));const x=r.results.find(x=>x.stat==='Rushing Yards');
 assert.equal(x.coverage.calibrationReady,true);assert.equal(x.coverage.evaluationReady,true);
 assert.equal(x.coverage.calibration.cases,x.calibrationCases);
 assert.equal(x.coverage.evaluation.cases,x.holdoutCases);
});
