'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {extend}=require('../scripts/nba-current-history');
const {nbaBoxscoreNormalize}=require('../scripts/nba-boxscore-foundation');
const now=Date.parse('2026-12-08T15:00:00Z');
const profile={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Fixture Player',team:'ATL',stat:'Points',records:[{gameId:'1',date:'2026-04-01',team:'ATL',opp:'BOS',minutes:30,value:20}]};
const context={status:'MATCHED_SOURCE_CONTEXT',playerKey:'nba:123',team:'ATL'};
const row={playerId:'123',gameId:'2',date:'2026-12-07',name:'Fixture Player',team:'ATL',opponent:'BOS',completed:true,minutes:32,points:25,rebounds:6,assists:4,threes:3,steals:1,blocks:0,turnovers:2};
test('append recent observed games without altering original or asserting completeness',()=>{const r=extend(profile,[row],context,{now});assert.equal(r.added,1);assert.equal(r.profile.records.at(-1).value,25);assert.equal(profile.records.length,1);assert.equal(r.coverageComplete,false);assert.equal(extend(r.profile,[row],context,{now}).added,0);});
test('reject conflicting identity, date, duplicate and overlapping statistics',()=>{for(const rows of [[{...row,name:'Other Player'}],[{...row,date:'2026-12-08'}],[row,row],[{...row,gameId:'1',date:'2026-04-01'}],[{...row,points:undefined}],[{...row,team:'BOS'}]])assert.equal(extend(profile,rows,context,{now}).status,'UNAVAILABLE');});
test('derive complete player history from a verified box score; missing stat remains excluded',()=>{
 const game={id:'2',start:'2026-12-07T20:00:00Z',home:'ATL',away:'BOS',status:'FINAL'};
 const raw={header:{id:'2',competitions:[{id:'2',date:game.start,status:{period:4,type:{name:'STATUS_FINAL',completed:true}},competitors:[{homeAway:'home',team:{abbreviation:'ATL'}},{homeAway:'away',team:{abbreviation:'BOS'}}]}]},boxscore:{teams:['ATL','BOS'].map(abbreviation=>({team:{abbreviation},statistics:[]})),players:['ATL','BOS'].map((abbreviation,i)=>({team:{abbreviation},statistics:[{keys:['minutes','fieldGoalsMade-fieldGoalsAttempted','freeThrowsMade-freeThrowsAttempted','turnovers','points','rebounds','assists','threePointFieldGoalsMade-threePointFieldGoalsAttempted','steals','blocks'],athletes:[{athlete:{id:String(123+i),displayName:'Fixture Player'},didNotPlay:false,stats:['32','8-15','6-7','2','25','6','4','3-5','1','0']}]}]}))}};
 const x=nbaBoxscoreNormalize(raw,game,{now});assert.equal(x.history.length,2);assert.deepEqual(x.history[0],row);
 raw.boxscore.players[0].statistics[0].athletes[0].stats.pop();const y=nbaBoxscoreNormalize(raw,game,{now});assert.equal(y.history.length,1);assert.equal(y.participation.ATL.players[0].participation,'PLAYED');
});
