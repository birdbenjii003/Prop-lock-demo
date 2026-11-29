'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {injuryResearchLookup:lookup}=require('./injury-research-lookup.js');
const P='00-0031234', A='00-0035678';
function fixture(season='2025'){
 return {schema_version:1,season,research_only:true,projection_enabled:false,causal_claim:false,final_inactive_verified:false,pregame_timestamp_verified:false,share_denominator:'observed_valid_player_rows_not_verified_team_totals',comparisons:[{team:'ATL',player_id:P,teammate_id:A,metric:'targets',position:'WR',present_n:5,absence_candidate_n:5,present_mean:4,absence_candidate_mean:7,difference:3,descriptive_standard_error:1,matched_n:5,matched_difference:2,reliability:'directionally_consistent_descriptive'}]};
}
function rejected(data,id=P){
 const r=lookup(data,id);
 assert.equal(r.status,'invalid_or_unavailable');
 assert.deepEqual(r.rows,[]);
 assert.equal(r.projection_enabled,false);
}
test('exact player and evidence label',()=>{
 const r=lookup([fixture()],P);
 assert.equal(r.status,'historical_research_available');
 assert.equal(r.rows.length,1);
 assert.equal(r.rows[0].difference,3);
 assert.equal(r.rows[0].matched_difference,2);
 assert.equal(r.rows[0].evidence_label,'Directionally consistent historical evidence');
 assert.equal(r.projection_enabled,false);
 assert.equal(r.final_inactive_verified,false);
 assert.equal(r.pregame_timestamp_verified,false);
});
test('does not match teammate or approximate identity',()=>{
 assert.equal(lookup([fixture()],A).status,'no_eligible_comparisons');
 rejected([fixture()],'0031234');
});
test('empty valid season is not missing data',()=>{
 const p=fixture('2024');p.comparisons=[];
 const r=lookup([p],P);
 assert.equal(r.status,'no_eligible_comparisons');
 assert.deepEqual(r.covered_seasons,['2024']);
 rejected([]);
});
test('seasons and historical teams stay separate',()=>{
 const a=fixture('2023');a.comparisons[0].team='BUF';
 const r=lookup([a,fixture()],P);
 assert.deepEqual(r.rows.map(x=>[x.season,x.team]),[['2025','ATL'],['2023','BUF']]);
});
test('reject duplicate seasons and rows',()=>{
 rejected([fixture(),fixture()]);
 const p=fixture();p.comparisons.push({...p.comparisons[0]});rejected([p]);
});
test('reject unsafe or missing flags',()=>{
 for(const k of ['projection_enabled','causal_claim','final_inactive_verified','pregame_timestamp_verified']){
  const p=fixture();p[k]=true;rejected([p]);delete p[k];rejected([p]);
 }
 const p=fixture();p.research_only=false;rejected([p]);
});
test('reject unsupported schema and denominator',()=>{
 for(const [k,v] of [['schema_version',2],['season','2026'],['share_denominator','verified']]){
  const p=fixture();p[k]=v;rejected([p]);
 }
});
test('reject invalid identity and metric fields',()=>{
 for(const [k,v] of [['player_id','bad'],['teammate_id',P],['team','atl'],['metric','constructor'],['position','OT'],['reliability','guaranteed']]){
  const p=fixture();p.comparisons[0][k]=v;rejected([p]);
 }
});
test('reject inconsistent sample and numerical fields',()=>{
 for(const [k,v] of [['present_n',4],['absence_candidate_n',15],['present_mean',NaN],['absence_candidate_mean',101],['difference',9],['descriptive_standard_error',-1],['matched_n',6],['matched_difference',Infinity]]){
  const p=fixture();p.comparisons[0][k]=v;rejected([p]);
 }
});
test('insufficient matchup evidence stays null',()=>{
 const p=fixture();Object.assign(p.comparisons[0],{matched_n:4,matched_difference:null,reliability:'stable_raw_context_insufficient'});
 assert.equal(lookup([p],P).rows[0].matched_difference,null);
 p.comparisons[0].matched_difference=0;rejected([p]);
});
test('invalid unrelated row blocks entire payload',()=>{
 const p=fixture();p.comparisons.push({...p.comparisons[0],player_id:'00-0039999',difference:999});rejected([p]);
});
test('lookup does not mutate source or expose extra fields',()=>{
 const p=fixture();p.comparisons[0].forecast=100;
 const before=JSON.stringify(p);const r=lookup([p],P);
 assert.equal(JSON.stringify(p),before);
 assert.equal(Object.hasOwn(r.rows[0],'forecast'),false);
});
