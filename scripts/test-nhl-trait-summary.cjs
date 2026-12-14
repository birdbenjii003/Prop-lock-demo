'use strict';
const assert=require('node:assert/strict');
const {traitSummary}=require('./nhl-trait-summary.cjs');
const {run,fields}=require('./nhl-research.cjs');
const opts={role:'SKATER',stat:'shots',line:3.5,opponent:'2'};
const sample={appearances:15,players:5,games:5,production:{mean:2}};
const refs=[{kind:'OBSERVED',value:2},{kind:'BASELINE',value:4},{kind:'EXPERIMENTAL_WEIGHTED',value:3}];
const peers=Array.from({length:7},(_,i)=>({playerKey:'nhl:'+(i+2),evidenceLevel:i<5?'ALL_SELECTED_METRICS':'PARTIAL_PROFILE'}));
const t={detailedProfile:{status:'DESCRIPTIVE_TRAIT_PROFILE',current:{games:10,status:'OBSERVED_PROFILE',minutes:{mean:20},production:{shots:{mean:4}},ratesPer60:{shots:12},efficiency:{value:.1},powerPlay:{share:.1}}},opponentProfile:{status:'DESCRIPTIVE_OPPONENT_PROFILE',against:sample},comparablePlayers:{status:'DESCRIPTIVE_COMPARABLE_POOL',eligiblePlayers:20,peers},matchupTime:{status:'DESCRIPTIVE_MATCHUP_TIME_SAMPLE',matches:Array.from({length:15},()=>({})),sample},productionDrivers:{production:{baseline:4,observed:2}},adaptiveWeighting:{methods:{equal:{mean:2}}},conflictAnalysis:{refs,flags:[{code:'ROLE_VS_MATCHED'}],missing:['FULL_PROFILE_SAMPLE']}};
const x=traitSummary(t,opts);
assert.equal(x.status,'DESCRIPTIVE_TRAIT_RESEARCH_READY');
assert.equal(x.player.current.per60,12);
assert.equal(x.comparablePool.matchedPlayers,7);
assert.equal(x.comparablePool.examples.length,5);
assert.equal(x.comparablePool.partialProfiles,2);
assert.equal(x.historicalMatchup.matchedAppearances,15);
assert.deepEqual(x.historicalMatchup.sample,sample);
assert.equal(x.conflicts.observedReferences.length,1);
assert.equal(x.conflicts.baselineReferences.length,1);
assert.equal(x.conflicts.weightedReferences.length,1);
assert.ok(x.warnings.includes('CONFLICTING_REFERENCES'));
assert.ok(x.warnings.includes('FULL_PROFILE_SAMPLE'));
assert.equal(x.weighting.selectedMethod,null);
assert.equal(x.ranges.predictiveRange,null);
assert.equal(x.productionEnabled,false);
assert.equal(x.independentEvidence,false);
assert.deepEqual(JSON.parse(JSON.stringify(x)),x);
assert.equal(traitSummary({},opts).status,'INSUFFICIENT_PLAYER_TRAITS');
assert.equal(traitSummary(t,{...opts,opponent:null}).status,'OPPONENT_UNAVAILABLE');
assert.equal(traitSummary(t,{...opts,line:null}).status,'LINE_UNAVAILABLE');
assert.equal(traitSummary({status:'GOALIE_ROLE_REQUIRED'},{...opts,role:'GOALIE'}).status,'GOALIE_ROLE_REQUIRED');
const rows=[];
for(const role of ['SKATER','GOALIE'])for(let i=0;i<12;i++){
 const playerId=role==='SKATER'?1:2;
 rows.push({sport:'NHL',playerId,playerKey:'nhl:'+playerId,role,position:role==='SKATER'?'C':'G',goalieRole:role==='GOALIE'?'STARTER':null,team:'1',opp:'2',date:'2025-11-'+String(i+1).padStart(2,'0'),gameId:String(i+1),seconds:role==='SKATER'?1200:3600,venueSide:'home',powerPlaySeconds:role==='SKATER'?120:null,stats:role==='SKATER'?{goals:1,assists:1,points:2,shots:4,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}:{saves:27,shotsAgainst:30,goalsAgainst:3}});
}
for(const role of Object.keys(fields))for(const stat of fields[role]){
 const q=run(rows,{role,stat,line:2.5,playerKey:role==='SKATER'?'nhl:1':'nhl:2',asOf:'2025-11-10',opponent:'2',goalieRole:role==='GOALIE'?'STARTER':null});
 const r=q.traitMatch.researchSummary;
 assert.equal(r.status,'LIMITED_MATCHUP_EVIDENCE');
 assert.equal(r.player.current.games,9);
 assert.equal(r.player.current.production.mean,rows.find(a=>a.role===role).stats[stat]);
 assert.equal(r.productionEnabled,false);
 assert.equal(r.overProbability,null);
 assert.deepEqual(JSON.parse(JSON.stringify(r)),r);
}
console.log('NHL_TRAIT_SUMMARY_PASS');
