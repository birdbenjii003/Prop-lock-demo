'use strict';
const assert=require('node:assert/strict'),{ownEvents,teamProof}=require('../scripts/prop-lock-ncaaf-full-recovery-budget-v1.cjs');
const g={id:'1',date:'2025-11-01',home:'10',away:'20'},r=(id,s)=>({gameId:g.id,date:g.date,team:'10',playerKey:'ncaaf:espn:'+id,completed:true,stats:{Carries:1,...s}}),a=r('1',{}),b=r('2',{'Fumbles Recovered':1}),c=r('3',{}),totals={'10':{fumbles:2,lost:1},'20':{fumbles:1,lost:1}},school=[{...b,defensiveRecoveries:1}];
const ev={id:'12345678',text:'Player One fumbled recovered by Player Three',type:'Fumble Recovery (Own)',conflict:false},cand=[{gameId:'1',playId:ev.id,role:'fumbler',team:'10',playerId:'1'},{gameId:'1',playId:ev.id,role:'recoverer',team:'10',playerId:'3'}],q=ownEvents(g,[ev],cand);
assert.equal(q.out.length,1);assert.equal(ownEvents(g,[{...ev,type:'Fumble Recovery (Opponent)'}],cand).out.length,0);assert.equal(ownEvents(g,[{...ev,text:ev.text+' penalty'}],cand).out.length,0);
assert.equal(teamProof(g,'10',[a,b,c],totals,school,q.out,new Set(),false).status,'UNEXHAUSTED_RECOVERY_CAP');
const exact=teamProof(g,'10',[a,b,c],totals,school,q.out,new Set(),true);assert.equal(exact.status,'CAP_EXHAUSTED');assert.equal(exact.proofs.find(x=>x.playerKey===c.playerKey).value,1);assert.equal(exact.proofs.find(x=>x.playerKey===a.playerKey).value,0);
assert.equal(teamProof(g,'10',[a,b,{...c,stats:{Carries:1,'Fumbles Recovered':0}}],totals,school,q.out,new Set(),true).status,'BOX_VS_EVENT_OR_SCHOOL_CONFLICT');
console.log('NCAAF full recovery budget tests passed');
