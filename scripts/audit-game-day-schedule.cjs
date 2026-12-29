'use strict';
const assert=require('node:assert/strict');
const {createGameDaySource,ROUTES}=require('./prop-lock-game-day-schedule.cjs');
(async()=>{const source=createGameDaySource({env:{PROP_LOCK_GAME_DAY_ENABLED:'true'}}),results=[];let requests=0;
 for(const sport of Object.keys(ROUTES)){const q=await source.snapshot({sport});requests+=q.requests??0;
  const again=await source.snapshot({sport});assert.equal(again.requests,0);
  results.push({sport,date:q.date??null,status:q.status,reason:q.reason??null,received:q.received??null,events:q.events.length,withheld:q.withheld??null,withheldReasons:q.withheldReasons??{},withheldExamples:q.withheldExamples??[],states:q.events.reduce((a,e)=>(a[e.state]=(a[e.state]??0)+1,a),{}),venueEvidence:q.events.filter(e=>e.venue).length,indoorEvidence:q.events.filter(e=>e.venue?.indoor!==null&&e.venue?.indoor!==undefined).length,cacheHit:again.cacheHit??false});
  assert.equal(q.paidRequests,0);assert.equal(q.coverageComplete,false);assert.equal(q.projection_enabled,false);
 }
 console.log('GAME_DAY_SOURCE_AUDIT',JSON.stringify({results,requests,paidRequests:0}));
 assert.equal(requests,6);
 assert.ok(results.every(r=>['SCOREBOARD_OBSERVED','NO_EVENTS_REPORTED'].includes(r.status)),'SOURCE_OR_SCHEMA_WITHHELD');
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
