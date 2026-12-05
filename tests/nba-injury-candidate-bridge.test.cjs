'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaInjuryCandidateBridge:bridge}=require('../scripts/nba-injury-candidate-bridge');
const now=Date.parse('2026-12-01T12:00:00Z'),at='2026-12-01T11:50:00Z',start='2026-12-02T00:00:00Z';
const context={status:'MATCHED_SOURCE_CONTEXT',team:'BOS',playerKey:'nba:123',game:{id:'1',start,opponent:'NYK',venue:'HOME'},rosterFetchedAt:at,scheduleFetchedAt:at};
const roster={provider:'ESPN',fetchedAt:at,players:[{id:'123',name:'Example Player',team:'BOS'}]};
const schedule={provider:'ESPN',team:'BOS',fetchedAt:at,games:[{id:'1',start,home:'BOS',away:'NYK',status:'SCHEDULED'}]};
const group={gameDate:'2026-12-01',clockET:'07:00',home:'BOS',away:'NYK',team:'BOS',reportSubmitted:true,entries:[{name:'Player, Example',status:'QUESTIONABLE'}]};
const candidate={status:'CANDIDATE_EXTRACTION',method:'PDF_CHARACTER_GEOMETRY',audit:{status:'FORMAT_PROBE_ONLY',filename:'Injury-Report_2026-12-01_06_45AM.pdf',sha256:'a'.repeat(64),pages:1,matchup_markers:1,status_word_markers:1,unsubmitted_markers:1},groups:[group,{...group,team:'NYK',reportSubmitted:false,entries:[]}]};
const run=(c=candidate,s=schedule,x=context,r=roster,f=at)=>bridge(c,s,x,r,{now,fetchedAt:f});
test('candidate flows through schedule and exact name matching without publication',()=>{const x=run();assert.equal(x.status,'CANDIDATE_MATCHED');assert.equal(x.snapshot.entries[0].playerId,'123');assert.equal(x.snapshot.reportedAt,'2026-12-01T11:45:00.000Z');assert.equal(x.publicationEnabled,false);});
test('audit mismatch and stale filename fail closed',()=>{for(const audit of [{...candidate.audit,status_word_markers:2},{...candidate.audit,filename:'Injury-Report_2026-12-01_04_30AM.pdf'}])assert.equal(run({...candidate,audit}).snapshot,null);});
test('unsubmitted group never becomes healthy',()=>{assert.equal(run({...candidate,audit:{...candidate.audit,status_word_markers:0,unsubmitted_markers:2},groups:candidate.groups.map(g=>({...g,reportSubmitted:false,entries:[]}))}).snapshot,null);});
test('wrong schedule, missing identity and future report fail closed',()=>{assert.equal(run(candidate,{...schedule,team:'NYK'}).snapshot,null);assert.equal(run(candidate,schedule,context,{...roster,players:[]}).snapshot,null);assert.equal(run(candidate,schedule,context,roster,'2026-12-01T11:40:00Z').snapshot,null);});

test('incomplete matchup withheld for both sides, unrelated complete matchup retained',()=>{
 const partial={...candidate,audit:{...candidate.audit,unsubmitted_markers:0},groups:[group]};
 assert.equal(run(partial).reason,'INCOMPLETE_MATCHUP');
 assert.equal(run(partial,schedule,{...context,team:'NYK'}).snapshot,null);
 const other={...group,away:'ATL',home:'DET',team:'DET',entries:[{name:'Other, Player',status:'OUT'}]};
 const mixed={...candidate,audit:{...candidate.audit,matchup_markers:2,status_word_markers:2},groups:[...candidate.groups,other]};
 assert.equal(run(mixed).status,'CANDIDATE_MATCHED');
 assert.equal(run({...mixed,groups:[...mixed.groups,other]}).snapshot,null);
});
