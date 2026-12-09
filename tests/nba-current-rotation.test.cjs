'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {analyze}=require('../scripts/nba-current-rotation');
const now=Date.parse('2026-12-08T15:00:00Z'),fetchedAt=new Date(now).toISOString();
function fixture(){
 const profile={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Fixture Player',team:'ATL',stat:'Points',records:[{gameId:'1',date:'2026-04-01',team:'ATL',opp:'BOS',minutes:30,value:20}]};
 const context={status:'MATCHED_SOURCE_CONTEXT',playerKey:'nba:123',team:'ATL',scheduleFetchedAt:fetchedAt,rosterFetchedAt:fetchedAt};
 const roster={provider:'ESPN',fetchedAt,players:[{id:'123',name:'Fixture Player',team:'ATL'},{id:'456',name:'Teammate',team:'ATL'}]};
 const schedule={provider:'ESPN',team:'ATL',fetchedAt,games:[]},history=[],participation={provider:'ESPN',team:'ATL',games:[]};
 for(let i=0;i<12;i++){const date='2026-11-'+String(i+1).padStart(2,'0'),gameId=String(i+100);
 schedule.games.push({id:gameId,start:date+'T20:00:00Z',home:'ATL',away:'BOS',status:'FINAL'});
 if(i===11)continue;
 const selected=i===10?{id:'123',participation:'DNP',minutes:0}:{id:'123',participation:'PLAYED',minutes:30,fga:12,fta:3,tov:2};
 participation.games.push({gameId,date,team:'ATL',status:'FINAL',players:[selected,i<5?{id:'456',participation:'PLAYED',minutes:30}:{id:'456',participation:'DNP',minutes:0}]});
 if(i<10)history.push({playerId:'123',name:'Fixture Player',gameId,date,team:'ATL',opponent:'BOS',completed:true,minutes:30,points:i<5?15:25,rebounds:4,assists:3,threes:1,steals:1,blocks:0,turnovers:2});
 }
 return {profile,opts:{context,roster,schedule,history,participation,now}};
}
test('coverage distinguishes played, explicit absence and missing; five per cohort',()=>{const {profile,opts}=fixture(),x=analyze(profile,20,opts);assert.equal(x.status,'OBSERVED_CURRENT_ROTATION');assert.equal(x.coverage.covered,11);assert.equal(x.coverage.played,10);assert.equal(x.coverage.explicitAbsences,1);assert.deepEqual(x.coverage.missing,['111']);assert.equal(x.coverage.allObservedAccountedFor,false);assert.equal(x.coverage.scheduleCompletenessVerified,false);assert.equal(x.comparisons[0].evidence.status,'DESCRIPTIVE_ROTATION_SPLITS');assert.equal(x.comparisons[0].conflict,true);assert.equal(x.projection_enabled,false);});
test('unknown teammate participation never counts as absence',()=>{const {profile,opts}=fixture();opts.participation.games[5].players.pop();const x=analyze(profile,20,opts);assert.equal(x.comparisons[0].evidence.status,'INSUFFICIENT_COMPARISON_SAMPLE');assert.equal(x.comparisons[0].evidence.withoutTeammate.games,4);assert.equal(x.comparisons[0].evidence.delta,null);});
test('conflicting game identity and stale snapshots rejected',()=>{const {profile,opts}=fixture();opts.history[0].opponent='NYK';assert.equal(analyze(profile,20,opts).reason,'HISTORY_GAME_CONFLICT');assert.equal(analyze(profile,20,{...opts,now:now+7200000}).reason,'SOURCE_STALE');});
test('browser rotation core parity',()=>{const read=n=>fs.readFileSync(path.join(__dirname,'../scripts',n),'utf8');assert.equal(read('nba-current-rotation-core.js'),read('nba-scenarios-rotation.js').replace("module.exports={nbaScenariosRotation};","if(typeof module!=='undefined')module.exports={nbaScenariosRotation};else window.nbaCurrentRotationCore=nbaScenariosRotation;"));});
