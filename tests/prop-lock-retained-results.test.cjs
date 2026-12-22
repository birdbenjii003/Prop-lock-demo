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
const {makeIndex,prepare,nativeGame}=require('../scripts/prop-lock-retained-results.cjs');
const archives={
 NFL:{source:'REPOSITORY_NFLVERSE_ARCHIVE',data:{rows:[{playerKey:'id:00-0000001',team:'CHI',opp:'DET',season:2025,week:11,stats:{'Rushing Yards':{value:65,volume:12}}}]}},
 NBA:{source:'SPORTSDATAVERSE_ESPN_NBA_PRIVATE',data:{rows:[{...data.NBA.rows[0],date:'2025-11-12'}]}},
 MLB:{source:'RETROSHEET_2026_CHADWICK_REGISTER',data:{rows:[{...bRows[0],date:'2025-11-12'}]}},
 NHL:{source:'RETAINED_NHL_SCHEDULE_AND_BOX_SCORES',data:{rows:[{...hRows[0],date:'2025-11-12'}]}},
 NCAAB:{source:'RETAINED_NCAAB_CURRENT',data:{rows:[{...cRows[0],date:'2025-11-12'}]}},
 NCAAF:{source:'RETAINED_NCAAF_FINAL_SUMMARIES',data:{rows:[{...fRows[0],date:'2025-11-12',start:startsAt}]}}
};
const bindings=c=>c.record.rows.map(r=>({rowId:r.id,...r.market,nativeGameId:nativeGame(r.market.sport,archives[r.market.sport].data.rows[0]),date:'2025-11-12',season:2025,week:11,source:archives[r.market.sport].source,mappingEvidence:'fixture-reviewed-mapping',finalEvidence:'fixture-final-evidence',startsAt,completedAt:'2025-11-13T02:00:00Z',observedAt:'2025-11-13T03:00:00Z',eventStatus:'FINAL'}));
test('all six native archives resolve exact identities and permit descriptive fixture comparisons',()=>{
 const c=commit(),b=bindings(c),g=prepare(c.record,anchor(c),b,archives,post);
 assert.equal(g.comparison.counts.compared,6,JSON.stringify(g.rows));assert.deepEqual(g.comparison.rows.map(r=>r.actual),[65,20,1,4,12,-10]);assert.equal(g.settlementVerified,false);
});
test('native ID, team, date, role and source namespace conflicts are withheld',()=>{
 const c=commit(),b=bindings(c);b[0].week=10;b[1].nativeGameId='wrong';b[2].role='PITCHER';b[3].date='2025-11-11';b[4].team='2';b[5].source='RETAINED_NCAAB_CURRENT';
 const g=prepare(c.record,anchor(c),b,archives,post);assert.equal(g.comparison.counts.compared,0);
 assert.deepEqual(g.rows.map(r=>r.reason),['RETAINED_NFL_WEEK_CONFLICT','RETAINED_APPEARANCE_MISSING','EVENT_BINDING_CONFLICT','RETAINED_DATE_CONFLICT','EVENT_BINDING_CONFLICT','RETAINED_SOURCE_NOT_ALIGNED']);
});
test('no final timestamp is fabricated; missing binding and contradictory start fail closed',()=>{
 const c=commit(),b=bindings(c);b[0].completedAt=null;b[1].observedAt='2025-11-14T00:00:00Z';b[2].eventStatus='LIVE';b.splice(3,1);
 const a=structuredClone(archives);a.NCAAF.data.rows[0].start='2025-11-12T22:00:00Z';
 const g=prepare(c.record,anchor(c),b,a,post);assert.equal(g.comparison.counts.compared,1);assert.equal(g.rows[5].reason,'RETAINED_START_CONFLICT');
});
test('duplicate identities and records without positive participation are withheld',()=>{
 const c=commit(),b=bindings(c),a=structuredClone(archives);
 a.NBA.data.rows[0].minutes=0;a.MLB.data.rows[0].stats.plateAppearances=0;a.NHL.data.rows.push({...a.NHL.data.rows[0]});a.NCAAF.data.rows[0].stats.Carries=0;
 const g=prepare(c.record,anchor(c),b,a,post);assert.equal(g.comparison.counts.compared,2);assert.equal(g.rows[3].reason,'AMBIGUOUS_RETAINED_APPEARANCE');assert.equal(g.rows[5].reason,'RETAINED_PARTICIPATION_UNPROVEN');
});
test('same stat across books cannot bypass per-row binding requirements',()=>{
 const i=input();i.entries.push({...i.entries[1],id:'second-book',market:{...i.entries[1].market,source:'second-book'}});
 const c=capture(brain,i,opt),b=bindings(c);b.pop();
 const g=prepare(c.record,anchor(c),b,archives,post);assert.equal(g.comparison.rows.at(-1).comparison,null);assert.equal(g.comparison.rows.at(-1).reason,'EVENT_BINDING_REQUIRED');
});
test('NCAAF new categories require positive role-related evidence, never zero-only rows',()=>{
 const {evidence}=require('../scripts/prop-lock-ncaaf-result-evidence.cjs');
 const r={completed:true,categories:['defensive','interceptions','fumbles','kicking'],stats:{'Total Tackles':2,'Solo Tackles':0,Sacks:.5,'Tackles for Loss':.5,'Passes Defended':0,'QB Hurries':0,'Defensive TDs':0,'Defensive Interceptions':1,'Interception Yards':0,'Interception TDs':0,Fumbles:0,'Fumbles Lost':0,'Fumbles Recovered':0,Carries:2,'Kicking Points':0,'Field Goal Attempts':1}};
 const stats=['Fumbles','Fumbles Lost','Fumbles Recovered','Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive TDs','Defensive Interceptions','Interception Yards','Interception TDs','Kicking Points'];
 for(const stat of stats)assert.ok(evidence(r,stat),stat);
 const zero={...r,stats:Object.fromEntries(Object.keys(r.stats).map(k=>[k,0]))};
 for(const stat of stats)assert.equal(evidence(zero,stat),null,stat);
 assert.equal(evidence({...r,categories:[]},'Sacks'),null);
 assert.equal(evidence({...r,completed:false},'Sacks'),null);
 assert.equal(evidence({...r,stats:{Sacks:0,Carries:5}},'Sacks'),null);
});
test('college football half-sacks and half-tackles for loss retain exact values, not rounded counts',()=>{
 const i=input();i.entries[5].market.stat='Sacks';i.entries[5].market.line=.5;
 const c=capture(brain,i,opt),a=structuredClone(archives);
 a.NCAAF.data.rows[0].categories=['defensive'];a.NCAAF.data.rows[0].stats={'Total Tackles':2,Sacks:.5};
 const g=prepare(c.record,anchor(c),bindings(c),a,post);
 assert.equal(g.comparison.rows[5].actual,.5);assert.equal(g.comparison.rows[5].comparison,'EQUAL');
 const {validResultValue}=require('../scripts/prop-lock-ncaaf-result-evidence.cjs');
 assert.equal(validResultValue('NCAAF','Tackles for Loss',1.5),true);
 assert.equal(validResultValue('NCAAF','Sacks',.25),false);
 assert.equal(validResultValue('NCAAF','Sacks',-.5),false);
 assert.equal(validResultValue('NBA','Points',.5),false);
});
