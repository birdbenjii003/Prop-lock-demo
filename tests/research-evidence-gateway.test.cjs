'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {adapt,SPORTS,METHODS}=require('../scripts/research-evidence-gateway.cjs');
const {nbaThreeStep}=require('../scripts/nba-three-step');
const mlb=require('../scripts/mlb-research.cjs'),nhl=require('../scripts/nhl-research.cjs');
const ncaab=require('../scripts/ncaab-research-workspace.cjs'),ncaaf=require('../scripts/ncaaf-research-workspace.cjs');
const asOf='2025-11-11',date=i=>'2025-11-'+String(i+1).padStart(2,'0');
const ctx=vm.createContext({});
for(const n of ['deep-dive-v2','scenarios-v2','scenarios-identity-bridge','trait-match','combined-research-context'])vm.runInContext(fs.readFileSync('scripts/'+n+'.js','utf8'),ctx);
const nflPlayer={source:'imported',sport:'NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))};
const nbaPlayer={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Fixture Player',team:'ATL',stat:'Points',records:Array.from({length:10},(_,i)=>({gameId:String(i+1),date:date(i),team:'ATL',opp:'BOS',minutes:30,value:20}))};
const bRows=Array.from({length:10},(_,i)=>({sport:'MLB',playerKey:'mlb:1',playerId:1,name:'Fixture',role:'BATTER',gameId:String(i+1),date:date(i),team:'147',opp:'111',stats:{plateAppearances:4,atBats:4,hits:1,totalBases:1,homeRuns:0,runs:0,rbi:0,walks:0,strikeouts:1,stolenBases:0}}));
const hRows=Array.from({length:10},(_,i)=>({sport:'NHL',playerKey:'nhl:1',playerId:1,name:'Fixture',role:'SKATER',position:'C',gameId:String(100+i),date:date(i),team:'10',opp:'8',venueSide:i%2?'away':'home',seconds:1200,stats:{goals:0,assists:1,points:1,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}}));
const cRows=[],fRows=[],games=[];
for(let i=0;i<10;i++){const gameId=String(100+i),d=date(i);games.push({id:gameId,date:d,start:d+'T23:00:00Z',home:'1',away:'2'});for(let p=1;p<=12;p++){const team=p<=6?'1':'2',opponent=team==='1'?'2':'1',base={provider:'ESPN',playerId:String(p),name:'Fixture '+p,gameId,date:d,team,opponent,venueSide:team==='1'?'home':'away',completed:true};cRows.push({...base,sport:'NCAAB',playerKey:'ncaab:espn:'+p,minutes:25,points:12,rebounds:3,assists:2,threes:2,steals:1,blocks:1,turnovers:2});fRows.push({...base,sport:'NCAAF',playerKey:'ncaaf:espn:'+p,start:d+'T23:00:00Z',stats:{Carries:10,'Rushing Yards':p===1?-10:50}});}}
const sources={
 NFL:()=>ctx.combinedResearchContext(nflPlayer,[nflPlayer],50,null,null,null,Date.parse(asOf)),
 NBA:()=>nbaThreeStep(nbaPlayer,19.5,{now:Date.parse(asOf),opponent:'BOS'}),
 MLB:()=>mlb.run(bRows,{playerKey:'mlb:1',role:'BATTER',stat:'hits',line:1.5,asOf,opponent:'111'}),
 NHL:()=>nhl.run(hRows,{playerKey:'nhl:1',role:'SKATER',stat:'shots',line:3.5,asOf,opponent:'8'}),
 NCAAB:()=>ncaab.createWorkspace({rows:cRows}).run({playerKey:'ncaab:espn:1',stat:'Points',line:12,asOf,opponent:'2'}),
 NCAAF:()=>ncaaf.createWorkspace({rows:fRows,games}).run({playerKey:'ncaaf:espn:1',stat:'Rushing Yards',line:-5,asOf,opponent:'2'})
};
for(const sport of SPORTS)test(sport+' actual engine fixture adapts, without mutating source',()=>{
 const source=sources[sport](),before=JSON.stringify(source),q=adapt({sport,source});
 assert.notEqual(q.status,'UNAVAILABLE',q.reason);assert.equal(q.sport,sport);assert.equal(q.playerKey,source.playerKey);assert.equal(q.line,source.line);assert.ok(q.historicalReferences.length);
 assert.equal(q.projection_enabled,false);assert.equal(q.combinedScore,null);assert.equal(q.overProbability,null);assert.equal(q.predictiveRange,null);assert.equal(q.marketLineVerified,false);
 assert.deepEqual(Object.keys(q.methods),Object.keys(METHODS));assert.ok(q.conditionalReferences.every(r=>r.kind==='CONDITIONAL'));assert.ok(q.historicalReferences.every(r=>r.kind==='HISTORICAL'));
 for(const [method,label] of Object.entries(METHODS))assert.deepEqual(q.methods[method].references,q.references.filter(r=>r.method===label));
 assert.equal(JSON.stringify(source),before);
});
test('signed NCAAF yards and negative line survive unchanged',()=>{const q=adapt({sport:'NCAAF',source:sources.NCAAF()});assert.ok(q.historicalReferences.some(r=>r.value===-10&&r.relation==='BELOW'));assert.ok(q.ranges.some(r=>r.low===-10));assert.ok(q.missing.includes('MISSING_METHOD_REFERENCE:Trait Match'));});
test('NFL unaligned matchup not promoted; no cutoff is invented',()=>{const q=adapt({sport:'NFL',source:sources.NFL()});assert.equal(q.asOf,null);assert.equal(q.contextAligned,false);assert.equal(q.methods.traitMatch.references.length,0);});
test('invalid/incompatible input, selection mismatch, malformed and unsigned negative evidence fail closed',()=>{
 const a=sources.NCAAB(),m=sources.MLB();
 for(const [sport,source] of [['NCAAF',a],['MLB',null],['NCAAB',{...a,method:'deepDive'}],['NCAAB',{...a,line:999}],['MLB',{...m,references:[...m.references,m.references[0]]}],['MLB',{...m,references:[{...m.references[0],value:-1}]}],['MLB',{...m,ranges:[{source:'bad',kind:'OBSERVED',low:2,high:1}]}],['MLB',{...m,references:[{...m.references[0],relation:'ABOVE'}]}]])assert.equal(adapt({sport,source}).status,'UNAVAILABLE');
 assert.equal(adapt({sport:'OTHER',source:m}).reason,'UNSUPPORTED_SPORT');
});
test('reported NBA absence preserves gate and excludes conditional references',()=>{const s=sources.NBA();const q=adapt({sport:'NBA',source:{...s,status:'REPORTED_PLAYER_OUT'}});assert.equal(q.status,'REPORTED_PLAYER_OUT');assert.equal(q.conditionalReferences.length,0);assert.equal(q.overProbability,null);});
