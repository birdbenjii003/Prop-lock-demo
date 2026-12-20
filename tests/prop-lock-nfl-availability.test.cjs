'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loadAvailability,assessAvailability}=require('../scripts/prop-lock-nfl-availability.cjs');
const teams='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
const now='2026-12-20T16:00:00Z',fetchedAt='2026-12-20T12:00:00Z',player={playerKey:'id:00-0000001',name:'Fixture RB',position:'RB'};
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nfl-availability-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const write=(name,v)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(v));
 const cross={schemaVersion:1,source:'nflverse/players',verification:'unverified',fetchedAt,count:1,entries:[{gsisId:'00-0000001',espnId:'11',name:'Fixture RB',position:'RB'}]};
 const roster=(team,athlete)=>({schemaVersion:1,sport:'NFL',type:'roster',source:'ESPN',verification:'unverified',scope:'controlled_batch',team,fetchedAt,count:1,athletes:[athlete]});
 const selected=roster('CHI',{espnId:'11',displayName:'Fixture RB',position:'RB'});
 const injury={schemaVersion:1,sport:'NFL',type:'injuries',source:'ESPN',verification:'unverified',scope:'league_injury_pilot',fetchedAt,teamsReported:['CHI'],count:1,injuries:[{team:'CHI',espnId:'11',espnIdEvidence:'ATHLETE_PROFILE_LINK',displayName:'Fixture RB',designation:'Questionable'}]};
 write('nfl_player_crosswalk.json',cross);
 for(const [i,team] of teams.entries())write(team==='ATL'?'nfl_roster_pilot_ATL.json':'nfl_roster_'+team+'.json',team==='CHI'?selected:roster(team,{espnId:String(100+i),displayName:'Other '+team,position:'QB'}));
 write('nfl_injuries.json',injury);
 const run=()=>assessAvailability(loadAvailability(dir,now),player,'CHI');
 return {dir,write,cross,selected,injury,run,roster};
}
test('exact ID, name, roster team and report match; uncertainty never changes forecast',t=>{
 const f=fixture(t),r=f.run();assert.equal(r.identityStatus,'ID_AND_ROSTER_CORROBORATED_UNVERIFIED');assert.equal(r.injuryStatus,'ID_TEAM_NAME_MATCH_UNVERIFIED');assert.equal(r.scenarioGate,'REPORTED_UNCERTAIN_REVIEW_ONLY');assert.equal(r.designation,'Questionable');assert.equal(r.upcomingAvailabilityVerified,false);assert.equal(r.automaticAdjustment,null);
 for(const [designation,gate] of [['Out','HOLD_REPORTED_UNAVAILABLE'],['Injured Reserve','HOLD_REPORTED_UNAVAILABLE'],['Suspension','HOLD_REPORTED_UNAVAILABLE'],['Active','REPORTED_ACTIVE_NOT_CLEARANCE']]){
  f.injury.injuries[0].designation=designation;f.write('nfl_injuries.json',f.injury);assert.equal(f.run().scenarioGate,gate);
 }
});
test('crosswalk ambiguity, name disagreement and stale roster fail closed',t=>{
 const f=fixture(t);
 f.cross.entries.push({...f.cross.entries[0],espnId:'12'});f.cross.count++;f.write('nfl_player_crosswalk.json',f.cross);assert.equal(f.run().reason,'CROSSWALK_ID_CONFLICT');
 f.cross.entries.pop();f.cross.count--;f.cross.entries[0].name='Someone Else';f.write('nfl_player_crosswalk.json',f.cross);assert.equal(f.run().reason,'CROSSWALK_NAME_CONFLICT');
 f.cross.entries[0].name='Fixture RB';f.write('nfl_player_crosswalk.json',f.cross);f.selected.fetchedAt='2026-12-18T05:00:00Z';f.write('nfl_roster_CHI.json',f.selected);assert.equal(f.run().reason,'ROSTER_STALE');
});
test('cross-team roster duplicate and missing team evidence fail closed',t=>{
 const f=fixture(t);f.write('nfl_roster_DET.json',f.roster('DET',{espnId:'11',displayName:'Fixture RB',position:'RB'}));assert.equal(f.run().reason,'CROSS_TEAM_ROSTER_ID_CONFLICT');
 fs.unlinkSync(path.join(f.dir,'nfl_roster_DET.json'));assert.equal(f.run().reason,'ROSTER_LEAGUE_COVERAGE_INCOMPLETE');
});
test('no injury entry or stale/inconsistent report is not clearance',t=>{
 const f=fixture(t);f.injury.injuries[0].espnId='12';f.write('nfl_injuries.json',f.injury);assert.equal(f.run().reason,'NO_MATCHED_INJURY_ENTRY_NOT_CLEARANCE');
 f.injury.injuries[0].espnId='11';f.injury.injuries[0].displayName='Other Name';f.write('nfl_injuries.json',f.injury);assert.equal(f.run().reason,'INJURY_TEAM_OR_NAME_CONFLICT');
 f.injury.injuries[0].displayName='Fixture RB';f.injury.fetchedAt='2026-12-19T23:00:00Z';f.write('nfl_injuries.json',f.injury);assert.equal(f.run().reason,'INJURY_REPORT_STALE_OR_FUTURE');
});
