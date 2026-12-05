'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaInjuryCrosswalk}=require('../scripts/nba-injury-crosswalk');
const {nbaInjuryContext}=require('../scripts/nba-injury-context');
const now=Date.parse('2026-12-01T12:00:00Z'),at='2026-12-01T11:50:00Z';
const p={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Example Player'};
const c={status:'MATCHED_SOURCE_CONTEXT',playerKey:p.playerKey,team:'BOS',game:{id:'1',start:'2026-12-02T00:00:00Z',opponent:'NYK',venue:'HOME'},rosterFetchedAt:at,scheduleFetchedAt:at};
const roster={provider:'ESPN',fetchedAt:at,players:[{id:'123',name:p.name,team:'BOS'},{id:'456',name:'Other Player',team:'BOS'}]};
const entry={name:'Player, Example',status:'QUESTIONABLE'};
const group={team:'BOS',home:'BOS',away:'NYK',gameStart:c.game.start,reportSubmitted:true,entries:[entry]};
const report={provider:'NBA_OFFICIAL',extractionStatus:'COMPLETE',sourceUrl:'https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-12-01_06_45AM.pdf',sha256:'a'.repeat(64),reportedAt:at,fetchedAt:at,groups:[group]};
const run=(r=report,rs=roster,ctx=c)=>nbaInjuryCrosswalk(ctx,rs,r,{now});
test('exact reversed name and matchup map to existing injury contract',()=>{const x=run();assert.equal(x.status,'CANDIDATE_MATCHED');assert.equal(x.snapshot.entries[0].playerId,'123');assert.equal(nbaInjuryContext(p,c,roster,x.snapshot,[],{now}).selectedStatus,'QUESTIONABLE');});
test('wrong opponent, venue, game time or repeated group rejected',()=>{for(const groups of [[{...group,away:'ATL'}],[{...group,home:'NYK',away:'BOS'}],[{...group,gameStart:'2026-12-03T00:00:00Z'}],[group,group]])assert.equal(run({...report,groups}).snapshot,null);});
test('unsubmitted group never implies availability',()=>{assert.equal(run({...report,groups:[{...group,reportSubmitted:false}]}).snapshot,null);assert.deepEqual(run({...report,groups:[{...group,entries:[]}]}).snapshot.entries,[]);});
test('unmatched names, unsupported status and duplicates reject entire group',()=>{for(const entries of [[{...entry,name:'Ex Player'}],[{...entry,status:'UNKNOWN'}],[entry,entry]])assert.equal(run({...report,groups:[{...group,entries}]}).snapshot,null);});
test('ambiguous roster names cannot resolve by guessing',()=>{assert.equal(run(report,{...roster,players:[...roster.players,{id:'999',name:p.name,team:'BOS'}]}).reason,'UNMATCHED_OR_AMBIGUOUS_ROW');});
test('stale, incomplete or untrusted provenance fields rejected',()=>{for(const r of [{...report,reportedAt:'2026-12-01T08:00:00Z'},{...report,extractionStatus:'PARTIAL'},{...report,sourceUrl:'https://example.com/report.pdf'},{...report,sha256:'x'}])assert.equal(run(r).snapshot,null);});
test('expired game or missing selected roster identity rejected',()=>{assert.equal(run(report,roster,{...c,game:{...c.game,start:'2026-12-01T10:00:00Z'}}).snapshot,null);assert.equal(run(report,roster,{...c,playerKey:'nba:999'}).snapshot,null);});

test('identity diagnostic distinguishes missing and duplicate matches without accepting either',()=>{const missing=run({...report,groups:[{...group,entries:[{...entry,name:'Unknown, Player'}]}]});assert.equal(missing.snapshot,null);assert.equal(missing.diagnostic.exactMatches,0);assert.equal(missing.diagnostic.reportName,'Unknown, Player');const ambiguous=run(report,{...roster,players:[...roster.players,{id:'999',name:p.name,team:'BOS'}]});assert.equal(ambiguous.snapshot,null);assert.equal(ambiguous.diagnostic.exactMatches,2);});

test('Yang Hansen matches exact family-name-first roster spelling',()=>{
 const rs={...roster,players:[{id:'123',name:'Yang Hansen',team:'BOS'}]};
 const rep={...report,groups:[{...group,entries:[{name:'Yang, Hansen',status:'QUESTIONABLE'}]}]};
 const result=run(rep,rs);
 assert.equal(result.status,'CANDIDATE_MATCHED');
 assert.equal(result.snapshot.entries[0].playerId,'123');
 assert.equal(result.snapshot.entries[0].name,'Yang Hansen');
 assert.equal(run(rep,{...rs,players:[...rs.players,{id:'456',name:'Hansen Yang',team:'BOS'}]}).snapshot,null);
 assert.equal(run({...rep,groups:[{...group,entries:[{name:'Yang, Hansen',status:'OUT'},{name:'Hansen, Yang',status:'OUT'}]}]},rs).reason,'DUPLICATE_PLAYER_ROW');
});
