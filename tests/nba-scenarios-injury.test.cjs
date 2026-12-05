'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaScenariosInjury:run}=require('../scripts/nba-scenarios-injury');
const now=Date.parse('2026-12-01T12:00:00Z'),at='2026-12-01T11:50:00Z',start='2026-12-02T00:00:00Z';
const profile={sport:'NBA',source:'historical',playerKey:'nba:123',name:'Example Player',stat:'Points',records:Array.from({length:10},(_,i)=>({gameId:String(i+1),date:'2026-11-'+String(i+1).padStart(2,'0'),team:'BOS',minutes:30,value:20}))};
const roster={provider:'ESPN',fetchedAt:at,players:[{id:'123',name:'Example Player',team:'BOS'},{id:'456',name:'Other Player',team:'BOS'}]};
const context={status:'MATCHED_SOURCE_CONTEXT',team:'BOS',playerKey:'nba:123',game:{id:'1',start,opponent:'NYK',venue:'HOME'},rosterFetchedAt:at,scheduleFetchedAt:at};
const schedule={provider:'ESPN',team:'BOS',fetchedAt:at,games:[{id:'1',start,home:'BOS',away:'NYK',status:'SCHEDULED'}]};
const group={gameDate:'2026-12-01',clockET:'07:00',home:'BOS',away:'NYK',team:'BOS',reportSubmitted:true,entries:[{name:'Player, Example',status:'OUT'}]};
const candidate={status:'CANDIDATE_EXTRACTION',method:'PDF_CHARACTER_GEOMETRY',audit:{status:'FORMAT_PROBE_ONLY',filename:'Injury-Report_2026-12-01_06_45AM.pdf',sha256:'a'.repeat(64),pages:1,matchup_markers:1,status_word_markers:1,unsubmitted_markers:1},groups:[group,{...group,team:'NYK',reportSubmitted:false,entries:[]}]};
const opts={candidate,roster,context,schedule,fetchedAt:at,now};
test('selected player out flags conditional estimates as unusable',()=>{const x=run(profile,20,opts);assert.equal(x.injury.status,'MATCHED_REPORT_CONTEXT');assert.equal(x.injury.selectedStatus,'OUT');assert.equal(x.conditionalEstimatesUsable,false);assert.equal(x.injuryAdjustedRange,null);assert.equal(x.projection_enabled,false);});
test('teammate absence does not transfer minutes',()=>{const c={...candidate,groups:[{...group,entries:[{name:'Player, Other',status:'OUT'}]},candidate.groups[1]]};const x=run(profile,20,{...opts,candidate:c});assert.equal(x.injury.rotationReview,true);assert.equal(x.injury.selectedStatus,null);assert.equal(x.injury.automaticMinutesAdjustment,null);assert.equal(x.injuryAdjustedRange,null);});
test('stale or missing source is unavailable',()=>{for(const o of [{...opts,now:now+7200000},{...opts,candidate:null}]){const x=run(profile,20,o);assert.equal(x.injury.status,'UNAVAILABLE');assert.equal(x.projection_enabled,false);}});
test('identity mismatch cannot produce injury context',()=>{const x=run({...profile,name:'Wrong Name'},20,opts);assert.equal(x.injury.status,'UNAVAILABLE');});

const opponentRoster={provider:'ESPN',fetchedAt:at,players:[{id:'789',name:'Opponent Player',team:'NYK'},{id:'790',name:'Another Opponent',team:'NYK'}]};
const opponentSchedule={...schedule,team:'NYK'};
const both={...candidate,audit:{...candidate.audit,status_word_markers:2,unsubmitted_markers:0},groups:[group,{...group,team:'NYK',entries:[{name:'Player, Opponent',status:'OUT'}]}]};
test('opponent absence includes roster anchor and flags review without numerical adjustment',()=>{
 const x=run(profile,20,{...opts,candidate:both,opponentRoster,opponentSchedule});
 assert.equal(x.opponentInjury.status,'MATCHED_REPORT_CONTEXT');
 assert.equal(x.opponentInjury.players[0].playerId,'789');
 assert.equal(x.opponentInjury.matchupReview,true);
 assert.ok(x.flags.includes('OPPONENT_ROTATION_REVIEW'));
 assert.equal(x.opponentInjury.automaticAdjustment,null);
 assert.equal(x.injuryAdjustedRange,null);
 assert.equal(x.projection_enabled,false);
});
test('opponent missing, stale, wrong game or unsubmitted remains unavailable',()=>{
 for(const extra of [{candidate:both},{candidate:both,opponentRoster:{...opponentRoster,fetchedAt:'2026-12-01T08:00:00Z'},opponentSchedule},{candidate:both,opponentRoster,opponentSchedule:{...opponentSchedule,games:[{...schedule.games[0],id:'2'}]}},{candidate,opponentRoster,opponentSchedule}]){
  const x=run(profile,20,{...opts,...extra});
  assert.equal(x.opponentInjury.status,'UNAVAILABLE');
  assert.equal(x.injury.status,'MATCHED_REPORT_CONTEXT');
  assert.equal(x.injuryAdjustedRange,null);
 }
});
test('opponent ambiguous player names withhold opponent evidence',()=>{
 const x=run(profile,20,{...opts,candidate:both,opponentRoster:{...opponentRoster,players:[...opponentRoster.players,{id:'999',name:'Opponent Player',team:'NYK'}]},opponentSchedule});
 assert.equal(x.opponentInjury.status,'UNAVAILABLE');
 assert.equal(x.opponentInjury.reason,'UNMATCHED_OR_AMBIGUOUS_ROW');
});
