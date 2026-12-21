'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {verifyLock,windowStatus,assessCases,runArchive}=require('../scripts/prop-lock-nba-reliability-gate.cjs');
const lock=require('../scripts/prop-lock-nba-reliability-lock.json');
const start=Date.parse(lock.start+'T00:00:00Z'),day=d=>new Date(start+d*86400000).toISOString().slice(0,10);
function fixtures(){return Array.from({length:40},(_,d)=>Array.from({length:20},(_,p)=>({stat:'Points',playerKey:'nba:'+(p+1),gameId:String(d*10+Math.floor(p/4)+1),date:day(d),priorThrough:day(d-1),actual:10,baseline:15,deep:14,deepScenario:13,threeStep:12,scenarioGapSample:3,trait:{eligible:true,latestDate:day(d-1)}}))).flat();}
test('lock validates code and prevents premature archive access',()=>{
 assert.match(verifyLock(),/^[0-9a-f]{64}$/);
 const early=Date.parse('2027-02-02T23:59:59Z'),unlock=Date.parse('2027-02-03T00:00:00Z');
 assert.equal(windowStatus(early).status,'WAITING_FOR_UNSEEN_GAME_WINDOW');
 assert.equal(windowStatus(unlock).status,'ELIGIBLE_FOR_LOCKED_REPLAY');
 const guarded=new Proxy({},{get(){throw Error('ARCHIVE_MUST_NOT_BE_READ');}});
 assert.equal(runArchive(guarded,early).status,'WAITING_FOR_UNSEEN_GAME_WINDOW');
 assert.throws(()=>runArchive({},unlock),/PRIVATE_ARCHIVE_REQUIRED/);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'prop-lock-hash-'));
 try{
  for(const file of Object.keys(lock.sha256)){const dest=path.join(tmp,file);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.copyFileSync(path.join(__dirname,'..',file),dest);}
  assert.equal(verifyLock(tmp),verifyLock());
  fs.appendFileSync(path.join(tmp,'scripts/nba-trait-match.js'),'\n// changed\n');assert.throws(()=>verifyLock(tmp),/LOCKED_IMPLEMENTATION_CHANGED/);
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
test('paired incremental evidence is evaluated separately and never enables predictions',()=>{
 const a=assessCases(fixtures()),p=a.results.find(r=>r.stat==='Points');
 assert.equal(p.primary.status,'CONTRIBUTION_SUPPORTED_IN_LOCKED_REPLAY_ONLY');
 assert.equal(p.deep.status,'CONTRIBUTION_SUPPORTED_IN_LOCKED_REPLAY_ONLY');
 assert.equal(p.scenarioContribution,'SUPPORTED_FOR_FURTHER_RESEARCH_ONLY');
 assert.equal(p.traitContribution,'SUPPORTED_FOR_FURTHER_RESEARCH_ONLY');
 assert.equal(p.traits.count,800);assert.equal(p.traits.improvedWeeks,6);
 for(const k of ['projection_enabled','calibrationVerified','marketLineVerified','livePredictionEnabled'])assert.equal(a[k],false);
 assert.equal(a.results.find(r=>r.stat==='Blocks').primary.status,'INSUFFICIENT_EVIDENCE');
 assert.equal(assessCases([]).status,'WAITING_FOR_ELIGIBLE_GAMES');
});
test('worsening, sparse and inconsistent weekly evidence cannot approve an adjustment',()=>{
 const rows=fixtures();
 const bad=assessCases(rows.map(r=>({...r,threeStep:16}))).results[0];assert.equal(bad.traitContribution,'WITHHELD_NO_INCREMENTAL_SUPPORT');
 const sparse=assessCases(rows.map((r,i)=>i<20?r:{...r,threeStep:r.deepScenario,trait:{eligible:false}})).results[0];assert.equal(sparse.traitContribution,'WITHHELD_INSUFFICIENT_EVIDENCE');
 const inconsistent=assessCases(rows.map(r=>({...r,threeStep:r.date<day(14)?10:13.1}))).results[0];assert.equal(inconsistent.traitContribution,'WITHHELD_NO_INCREMENTAL_SUPPORT');assert.ok(inconsistent.traits.relativeReduction>0);
 const equal=assessCases(rows.map(r=>({...r,threeStep:r.deepScenario}))).results[0];assert.equal(equal.traitContribution,'WITHHELD_NO_INCREMENTAL_SUPPORT');
});
test('window, duplicates, same-day leakage and invented fallback are rejected',()=>{
 const rows=fixtures(),x=rows[0];
 assert.equal(assessCases([...rows,{...x,date:day(-1)},{...x,date:lock.endExclusive}]).results[0].primary.count,800);
 assert.throws(()=>assessCases([...rows,x]),/DUPLICATE_REPLAY_CASE/);
 assert.throws(()=>assessCases([{...x,priorThrough:x.date}]),/INVALID_OR_LEAKED/);
 assert.throws(()=>assessCases([{...x,trait:{eligible:true,latestDate:x.date}}]),/INVALID_OR_LEAKED/);
 assert.throws(()=>assessCases([{...x,trait:{eligible:false}}]),/INVALID_OR_LEAKED/);
 const unlock=Date.parse('2027-02-03T00:00:00Z');
 assert.throws(()=>runArchive({schemaVersion:1,source:'SPORTSDATAVERSE_ESPN_NBA_PRIVATE',rows:[],coverage:[{season:2027,lastDate:'2027-01-31',completedScheduleGames:700,gamesWithRows:700}]},unlock),/ARCHIVE_WINDOW_INCOMPLETE/);
});
