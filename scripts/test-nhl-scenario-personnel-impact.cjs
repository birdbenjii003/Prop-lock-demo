'use strict';
const assert=require('node:assert/strict');
const {personnelImpact}=require('./nhl-scenario-personnel-impact.cjs');
const own=[],rows=[];
for(let i=0;i<13;i++){
 const date=new Date(Date.UTC(2025,10,1+i)).toISOString().slice(0,10),gameId=String(i+1),present=i<6;
 const g={playerKey:'nhl:1',gameId,date,role:'SKATER',position:'C',goalieRole:null,team:'1',opp:'2',seconds:present?1200:1800,stats:{shots:present?4:9}};
 own.push(g);rows.push(g);
 for(const team of ['1','2']){
  for(let p=0;p<(i===12?5:12);p++)rows.push({playerKey:'nhl:'+((team==='1'?100:200)+p),gameId,date,role:'SKATER',team,opp:team==='1'?'2':'1'});
  if(present)rows.push({playerKey:team==='1'?'nhl:99':'nhl:299',gameId,date,role:'SKATER',team,opp:team==='1'?'2':'1'});
 }
}
const opts={role:'SKATER',stat:'shots',line:5.5,asOf:'2025-11-15',opponent:'2'};
const q=personnelImpact(own,rows,opts);
assert.equal(q.status,'DESCRIPTIVE_PERSONNEL_IMPACT');
assert.equal(q.windowGames,13);
for(const [entries,id] of [[q.teammates,'nhl:99'],[q.opponents,'nhl:299']]){
 const t=entries.find(r=>r.playerKey===id);
 assert.equal(t.present.games,6);assert.equal(t.notObserved.games,6);assert.equal(t.unknownGames,1);
 assert.equal(t.contrast.productionDelta,5);assert.equal(t.contrast.minutesDelta,10);assert.equal(t.contrast.workloadDelta,2);assert.equal(t.contrast.rateDelta,3);
 assert.equal(t.absenceVerified,false);
 assert.equal(t.present.lineComparison.below,6);assert.equal(t.notObserved.lineComparison.above,6);
}
assert.equal(q.injuryStatus,'UNAVAILABLE');assert.deepEqual(q.confirmedAbsences,[]);
assert.equal(q.productionEnabled,false);assert.equal(q.adjustment,null);
assert.equal(personnelImpact(own,[...rows,rows[0]],opts).status,'HISTORY_CONFLICT');
assert.equal(personnelImpact(own,rows,{...opts,opponent:'3'}).opponents.length,0);
assert.deepEqual(personnelImpact([...own].reverse(),[...rows].reverse(),opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_SCENARIO_PERSONNEL_IMPACT_PASS');
