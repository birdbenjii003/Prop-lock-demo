'use strict';
const assert=require('node:assert/strict');
const {resistance}=require('./nhl-trait-resistance.cjs');
const rows=[];
const date=i=>new Date(Date.UTC(2025,8,1+i)).toISOString().slice(0,10);
for(let p=1;p<=5;p++)for(let i=0;i<30;i++){
 const opp=i<10?'9':['2','3','4'][(i-10)%3];
 rows.push({playerKey:'nhl:'+p,gameId:String(i*10+p),role:'SKATER',position:'C',goalieRole:null,team:'1',opp,date:date(i),stats:{shots:i<10?6:1}});
}
const own=Array.from({length:16},(_,i)=>({playerKey:'nhl:99',gameId:String(900+i),role:'SKATER',position:'C',goalieRole:null,team:'8',opp:i<10?'9':i%2?'3':'4',date:date(i<10?i+10:i+20),stats:{shots:i<10?2:8}}));
const opts={role:'SKATER',stat:'shots',asOf:date(50),playerKey:'nhl:99',position:'C',opponent:'2'};
const q=resistance(own,rows,opts);
assert.equal(q.status,'EXPLORATORY_TRAIT_RESISTANCE');
assert.equal(q.opponentProfile.kind,'LOW_PRODUCTION');
assert.equal(q.similarClass.appearances,6);
assert.equal(q.similarClass.teams,2);
assert.equal(q.similarClass.positive,6);
assert.equal(q.classification,'OBSERVED_RESISTANCE');
assert.equal(q.direct.appearances,0);
assert.equal(q.productionEnabled,false);
assert.equal(q.validatedPatterns,false);
const low=own.map((r,i)=>i>=10?{...r,stats:{shots:0}}:r);
assert.equal(resistance(low,rows,opts).classification,'OBSERVED_VULNERABILITY');
assert.equal(resistance(own,rows,{...opts,opponent:null}).status,'OPPONENT_REQUIRED');
assert.equal(resistance(own,[...rows,rows[0]],opts).status,'HISTORY_CONFLICT');
assert.deepEqual(resistance([...own].reverse(),[...rows].reverse(),opts),q);
assert.deepEqual(resistance(own,[...rows,{...rows[0],gameId:'99999',date:opts.asOf}],opts),q);
assert.deepEqual(JSON.parse(JSON.stringify(q)),q);
console.log('NHL_TRAIT_RESISTANCE_PASS');
