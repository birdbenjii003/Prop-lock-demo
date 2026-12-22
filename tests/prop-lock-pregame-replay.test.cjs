'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWorkspace}=require('../scripts/multisport-research-workspace.cjs');
const {SPORTS,METHODS}=require('../scripts/research-evidence-gateway.cjs');
const asOf='2025-11-11',date=i=>'2025-11-'+String(i+1).padStart(2,'0');
const nflPlayer={source:'imported',sport:'NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))};
const nbaPlayer={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Fixture Player',team:'ATL',stat:'Points',records:Array.from({length:10},(_,i)=>({gameId:String(i+1),date:date(i),team:'ATL',opp:'BOS',minutes:30,value:20}))};
const bRows=Array.from({length:10},(_,i)=>({sport:'MLB',playerKey:'mlb:1',playerId:1,name:'Fixture',role:'BATTER',gameId:String(i+1),date:date(i),team:'147',opp:'111',stats:{plateAppearances:4,atBats:4,hits:1,totalBases:1,homeRuns:0,runs:0,rbi:0,walks:0,strikeouts:1,stolenBases:0}}));
const hRows=Array.from({length:10},(_,i)=>({sport:'NHL',playerKey:'nhl:1',playerId:1,name:'Fixture',role:'SKATER',position:'C',gameId:String(100+i),date:date(i),team:'10',opp:'8',venueSide:i%2?'away':'home',seconds:1200,stats:{goals:0,assists:1,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}}));
const cRows=[],fRows=[],games=[];
for(let i=0;i<10;i++){const gameId=String(100+i),d=date(i);games.push({id:gameId,date:d,start:d+'T23:00:00Z',home:'1',away:'2'});for(let p=1;p<=12;p++){const team=p<=6?'1':'2',opponent=team==='1'?'2':'1',base={provider:'ESPN',playerId:String(p),name:'Fixture '+p,gameId,date:d,team,opponent,venueSide:team==='1'?'home':'away',completed:true};cRows.push({...base,sport:'NCAAB',playerKey:'ncaab:espn:'+p,minutes:25,points:12,rebounds:3,assists:2,threes:2,steals:1,blocks:1,turnovers:2});fRows.push({...base,sport:'NCAAF',playerKey:'ncaaf:espn:'+p,start:d+'T23:00:00Z',stats:{Carries:10,'Rushing Yards':p===1?-10:50}});}}
const nflThrough={season:2025,week:10};
const data={
 NFL:{profiles:[{...nflPlayer,name:'Fixture NFL'},{...nflPlayer,name:'Fixture NFL',stat:'Carries',records:nflPlayer.records.map(r=>({...r,value:12}))}]},
 NBA:{rows:nbaPlayer.records.map(r=>({playerId:'123',name:'Fixture NBA',gameId:r.gameId,date:r.date,team:r.team,opponent:r.opp,completed:true,minutes:r.minutes,points:r.value,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}))},
 MLB:{rows:bRows},NHL:{rows:hRows},NCAAB:{rows:cRows},NCAAF:{rows:fRows,games}
};
const w=createWorkspace(data);
const common={asOf,nflThrough};
const selections={
 NFL:{playerKey:'id:00-0000001',stat:'Rushing Yards',line:50,opponent:'DET'},
 NBA:{playerKey:'nba:123',stat:'Points',line:19.5,opponent:'BOS'},
 MLB:{playerKey:'mlb:1',role:'BATTER',stat:'hits',line:1.5,opponent:'111'},
 NHL:{playerKey:'nhl:1',role:'SKATER',stat:'shots',line:3.5,opponent:'8'},
 NCAAB:{playerKey:'ncaab:espn:1',stat:'Points',line:12,opponent:'2'},
 NCAAF:{playerKey:'ncaaf:espn:1',stat:'Rushing Yards',line:-5,opponent:'2'}
};
const {createBrain}=require('../scripts/prop-lock-brain.cjs');
const {capture,grade,digest}=require('../scripts/prop-lock-pregame-replay.cjs');
const brain=createBrain(data),snapshotAt='2025-11-12T15:00:00Z',observedAt='2025-11-12T14:55:00Z',startsAt='2025-11-12T23:00:00Z';
const teams={NFL:'CHI',NBA:'ATL',MLB:'147',NHL:'10',NCAAB:'1',NCAAF:'1'};
const input=()=>({snapshotAt,nflThrough,entries:SPORTS.map(sport=>({id:sport,event:{sport,eventId:'fixture-'+sport,teams:[teams[sport],selections[sport].opponent],startsAt,observedAt,source:'fixture-schedule'},market:{sport,eventId:'fixture-'+sport,team:teams[sport],...selections[sport],observedAt,source:'fixture-market'}}))});
const opt={clock:()=>snapshotAt,revision:'a'.repeat(40)};
const post={clock:()=> '2025-11-13T04:00:00Z'};
const commit=()=>capture(brain,input(),opt);
const anchor=c=>({...c.receipt,recordedAt:'2025-11-12T15:01:00Z'});
const final=(row,value)=>({...row.market,value,eventStatus:'FINAL',startsAt,completedAt:'2025-11-13T02:00:00Z',observedAt:'2025-11-13T03:00:00Z',source:'fixture-result',participation:'PLAYED'});
test('real combined Brain capture covers six sports; date sports freeze native references, NFL without week alignment remains unavailable',()=>{
 const c=commit();assert.equal(c.status,'CAPTURED_UNVERIFIED');assert.equal(c.record.rows.length,6);
 assert.equal(c.record.rows[0].researchDigest,null);
 for(const r of c.record.rows.slice(1)){assert.ok(r.references.length,r.id);assert.match(r.researchDigest,/^[a-f0-9]{64}$/);}
 assert.equal(c.receipt.sha256,digest(c.record));assert.equal(c.record.projection_enabled,false);
});
test('grade preserves all six scopes, exact line equality and signed yard outcome, no verified settlement or confidence',()=>{
 const c=commit(),values=[60,20,1,4,12,-10],o=c.record.rows.map((r,i)=>final(r,values[i]));
 const g=grade(c.record,anchor(c),o,post);assert.equal(g.counts.compared,6);assert.deepEqual(g.rows.map(r=>r.comparison),['ABOVE','ABOVE','BELOW','ABOVE','EQUAL','BELOW']);assert.equal(g.rows[0].referenceErrors.length,0);assert.ok(g.rows[1].referenceErrors.length);assert.equal(g.calibrationVerified,false);assert.equal(g.independentTimestampVerified,false);
});
test('edited commitment and late receipt fail closed',()=>{
 const c=commit(),r=structuredClone(c.record);r.rows[1].market.line=1;
 assert.equal(grade(r,anchor(c),[],post).reason,'COMMITMENT_OR_RECEIPT_INVALID');
 const g=grade(c.record,{...anchor(c),recordedAt:startsAt},[],post);assert.ok(g.rows.every(r=>r.reason==='RECEIPT_NOT_PREGAME'));
});
test('missing, duplicate, mismatched, nonfinal, DNP and future results never grade as zero',()=>{
 const c=commit(),r=c.record.rows,o=r.map(x=>final(x,2));
 o[0].team='WRONG';o[1].eventStatus='LIVE';o[2].participation='DNP';o[3].observedAt='2025-11-15T00:00:00Z';o[4].startsAt='2025-11-12T22:00:00Z';o.push({...o[5],value:3});
 const g=grade(c.record,anchor(c),o,post);
 assert.deepEqual(g.rows.map(x=>x.reason),['MATCHED_OUTCOME_MISSING','FINAL_TIMING_UNVERIFIED','PARTICIPATION_STAT_OR_SOURCE_UNVERIFIED','FINAL_TIMING_UNVERIFIED','FINAL_TIMING_UNVERIFIED','AMBIGUOUS_OUTCOME']);
 assert.equal(g.counts.compared,0);
});
test('late capture, duplicate rows, conflicting event metadata and expired pregame snapshot are withheld',()=>{
 assert.equal(capture(brain,input(),{...opt,clock:()=>startsAt}).reason,'CAPTURE_SNAPSHOT_STALE_OR_FUTURE');
 const i=input();i.entries.push({...i.entries[1],id:'duplicate'});
 const c=capture(brain,i,opt);assert.equal(c.record.rows.at(-1).reason,'DUPLICATE_MARKET_CAPTURE');
 i.entries.at(-1).event={...i.entries.at(-1).event,startsAt:'2025-11-13T00:00:00Z'};
 assert.equal(capture(brain,i,opt).reason,'CONFLICTING_EVENT_IDENTITY');
});
test('commitment is independent of later caller mutation and canonical key order',()=>{
 const i=input(),c=capture(brain,i,opt);i.entries[1].market.line=3;assert.equal(c.record.rows[1].market.line,19.5);
 assert.equal(c.receipt.sha256,digest(Object.fromEntries(Object.entries(c.record).reverse())));
});
test('aligned NFL week captures actual three-step references and rejects same-event-week history',()=>{
 const i=input(),entry=i.entries[0];entry.event.eventId='987';entry.market.eventId='987';
 const codes='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
 const game=(id,kickoff,week,a,b,state)=>({id:String(id),kickoff,season:2025,seasonType:2,week,state,completed:state==='post',teams:[{abbreviation:a,homeAway:'home'},{abbreviation:b,homeAway:'away'}]});
 const snap=(events,fetchedAt)=>({schemaVersion:1,sport:'NFL',type:'schedule',source:'ESPN',verification:'unverified',scope:'provider_default_scoreboard',fetchedAt,count:events.length,events});
 i.nflSchedule=snap([game(987,startsAt,11,'CHI','DET','pre')],observedAt);
 i.nflCompletedSchedule=snap(Array.from({length:16},(_,j)=>game(j+1,'2025-11-09T18:00:00Z',10,codes[2*j],codes[2*j+1],'post')),'2025-11-11T12:00:00Z');
 const c=capture(brain,i,opt);assert.ok(c.record.rows[0].references.length);assert.match(c.record.rows[0].researchDigest,/^[a-f0-9]{64}$/);
 i.nflThrough={season:2025,week:11};const bad=capture(brain,i,opt);assert.equal(bad.record.rows[0].researchDigest,null);
});
