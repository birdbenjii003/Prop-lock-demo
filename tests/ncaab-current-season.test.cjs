'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {teamSchedule,select,classify}=require('../scripts/ncaab-current-season.cjs');
const now=Date.parse('2026-12-19T15:00:00Z'),start='2026-12-10T20:00:00Z',status={type:{name:'STATUS_FINAL',completed:true}};
const c={id:'100',status,competitors:[{homeAway:'home',team:{id:'1'}},{homeAway:'away',team:{id:'2'}}]};
const e={id:'100',date:start,competitions:[c]},raw={team:{id:'1'},season:{year:2027},events:[e]},opt={season:2027,now};
test('team-season schedule accepts only final matching events, retains exact start',()=>{
 const r=teamSchedule(raw,'1',opt);assert.equal(r.status,'TEAM_SCHEDULE_OBSERVED');assert.equal(r.games.length,1);assert.equal(r.games[0].start,'2026-12-10T20:00:00.000Z');
 assert.equal(teamSchedule(raw,'3',opt).status,'SCHEDULE_UNVERIFIED');
 assert.equal(teamSchedule(raw,'1',{...opt,season:2026}).status,'SCHEDULE_UNVERIFIED');
 assert.equal(teamSchedule({...raw,events:[e,e]},'1',opt).status,'SCHEDULE_UNVERIFIED');
 assert.equal(teamSchedule({...raw,events:[{...e,date:'2025-12-10T20:00:00Z'}]},'1',opt).games.length,0);
 assert.equal(teamSchedule({...raw,events:[{...e,competitions:[{...c,status:{type:{name:'STATUS_SCHEDULED',completed:false}}}]}]},'1',opt).games.length,0);
});
test('shared event is fetched once and cross-team conflicts block',()=>{
 const a=teamSchedule(raw,'1',opt),b=teamSchedule({...raw,team:{id:'2'}},'2',opt);assert.equal(select([a,b]).length,1);
 assert.throws(()=>select([a,{...b,games:[{...b.games[0],home:'3'}]}]),/CROSS_TEAM_EVENT_CONFLICT/);
});
test('current team consecutive appearances do not count prior season or other team',()=>{
 const snapshot={event:{home:'1',away:'2'},teams:{1:{team:'1',players:[{playerKey:'p'},{playerKey:'q'}]}}};
 const rows=Array.from({length:6},(_,i)=>({playerKey:'p',team:i===0?'9':'1',date:'2026-12-0'+(i+1),gameId:String(i+1)}));
 const r=classify(snapshot,rows,[{playerKey:'p',team:'9',date:'2025-12-01'},{playerKey:'q',team:'1',date:'2025-12-01'}]);
 assert.equal(r[0].priorTeamChanged,true);assert.equal(r[0].currentSeasonAppearances,6);assert.equal(r[0].currentTeamConsecutiveAppearances,5);assert.equal(r[0].ready,true);assert.equal(r[0].transferConfirmed,false);assert.equal(r[1].ready,false);
});
