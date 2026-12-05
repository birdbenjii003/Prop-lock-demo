'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {collect}=require('../scripts/nba-injury-scheduled-audit.cjs');
const now=Date.parse('2026-12-01T12:00:00Z'),at='2026-12-01T11:50:00Z',start='2026-12-02T00:00:00Z';
const group={gameDate:'2026-12-01',clockET:'07:00',home:'BOS',away:'NYK',team:'BOS',reportSubmitted:true,entries:[{name:'Player, Example',status:'QUESTIONABLE'}]};
const input={fetchedAt:at,candidate:{status:'CANDIDATE_EXTRACTION',method:'PDF_CHARACTER_GEOMETRY',audit:{status:'FORMAT_PROBE_ONLY',filename:'Injury-Report_2026-12-01_06_45AM.pdf',sha256:'a'.repeat(64),pages:1,matchup_markers:1,status_word_markers:1,unsubmitted_markers:1},groups:[group,{...group,team:'NYK',reportSubmitted:false,entries:[]}]}};
const calls=[];
const fetchProvider=async(team,kind)=>{calls.push([team,kind]);return kind==='roster'?{provider:'ESPN',fetchedAt:at,players:[{id:'123',name:'Example Player',team}]}:{provider:'ESPN',team,fetchedAt:at,games:[{id:'1',start,home:'BOS',away:'NYK',status:'SCHEDULED'}]};};
test('only submitted groups requested, snapshot remains diagnostic',async()=>{calls.length=0;const x=await collect(input,null,{fetchProvider,clock:()=>now});assert.equal(x.snapshots.length,1);assert.equal(x.publicationEnabled,false);assert.equal(x.unsubmittedGroups,1);assert.equal(calls.length,2);assert.equal(x.results[0].status,'BASELINE');const y=await collect(input,x,{fetchProvider,clock:()=>now});assert.equal(y.results[0].status,'UNCHANGED');});
test('failed source does not preserve stale current snapshots',async()=>{const x=await collect(input,null,{fetchProvider:async()=>{throw Error('offline');},clock:()=>now});assert.equal(x.snapshots.length,0);assert.equal(x.results[0].reason,'offline');});
test('reject excessive request budget',async()=>{await assert.rejects(collect(input,null,{limit:9}),/limit/);});

test('coverage ledger distinguishes all 30 teams from current verified data',async()=>{
 const x=await collect(input,null,{fetchProvider,clock:()=>now});
 assert.equal(Object.keys(x.coverage).length,30);
 assert.equal(x.coverageSummary.everPassed,1);
 assert.equal(x.coverageSummary.currentlyMatched,1);
 assert.equal(x.coverage.NYK.lastPassedAt,null);
 const y=await collect(input,x,{fetchProvider:async()=>{throw Error('offline');},clock:()=>now});
 assert.equal(y.coverageSummary.everPassed,1);
 assert.equal(y.coverageSummary.currentlyMatched,0);
 assert.equal(y.coverage.BOS.lastResult,'offline');
 assert.deepEqual(y.snapshots,[]);
});
test('previous successful snapshots seed historical coverage only',()=>{
 const {coverageLedger}=require('../scripts/nba-injury-scheduled-audit.cjs');
 const previous={snapshots:[{status:'CANDIDATE_MATCHED',publicationEnabled:false,snapshot:{team:'POR',reportSubmitted:true,fetchedAt:at}}]};
 const ledger=coverageLedger(previous,[],[],now);
 assert.equal(ledger.POR.lastPassedAt,at);
 assert.equal(ledger.MEM.lastPassedAt,null);
});
test('never attempted eligible teams take priority over previously attempted teams',async()=>{
 const extra={...group,home:'MEM',away:'POR',team:'MEM',reportSubmitted:true};
 const expanded={...input,candidate:{...input.candidate,groups:[...input.candidate.groups,extra,{...extra,team:'POR',reportSubmitted:false,entries:[]}]}};
 const prior={coverage:{BOS:{lastAttemptAt:at,lastPassedAt:at,lastResult:'BASELINE'}}};
 const attempted=[];
 const x=await collect(expanded,prior,{limit:1,clock:()=>now,fetchProvider:async(team)=>{attempted.push(team);throw Error('offline');}});
 assert.equal(x.attemptedTeams,1);
 assert.deepEqual(attempted,['MEM','MEM']);
});
