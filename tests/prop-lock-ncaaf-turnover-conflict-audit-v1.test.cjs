'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{auditGame}=require('../scripts/prop-lock-ncaaf-turnover-conflict-audit-v1.cjs');
test('cross-check school interception and actual opposing recovery only',()=>{
 const g={id:'10',home:'1',away:'2'},events=[{id:'11',text:'interception',type:'Interception'},{id:'12',text:'fumble',type:'Fumble'}],c=(playId,role,team,playerId)=>({gameId:'10',playId,role,team,playerId});
 const candidates=[c('11','interception','1','3'),c('12','fumbler','2','4'),c('12','recoverer','1','3'),c('12','opposing_recovery_pair','2','4')];
 const school=[{team:'1',playerKey:'ncaaf:espn:3',interceptions:0,defensiveRecoveries:1}];
 const x=auditGame(g,events,[],school,candidates,{});
 assert.equal(x.states['SCHOOL_BOOK|interception|EXCESS'],1);assert.equal(x.states['SCHOOL_BOOK|opposing_recoverer|MATCH'],1);assert.equal(x.excess[0].events[0].playId,'11');
 assert.throws(()=>auditGame(g,events,[],school,[...candidates,candidates[0]],{}),/EVENT_CANDIDATE_CONFLICT/);
});
