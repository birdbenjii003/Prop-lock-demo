'use strict';
// Acceptance audit only: real retained data and schedule, synthetic thresholds.
const assert=require('node:assert/strict'),path=require('node:path');
const {loadEvidence,loadProfiles}=require('./prop-lock-nfl-auto.cjs');
const {researchPublishedNflMarkets}=require('./prop-lock-brain.cjs');
const root=path.join(__dirname,'..'),dir=process.argv[2];
assert.ok(dir,'Temporary live evidence directory is required');
const snapshotAt=new Date().toISOString(),e=loadEvidence(dir,snapshotAt);
assert.ok(!e.reason,e.reason);
const loaded=loadProfiles(root,e);
const markets=[];
for(const event of e.mapped.filter(x=>x.state==='pre'&&x.completed!==true&&Date.parse(x.kickoff)>Date.parse(snapshotAt))){
 const teams=event.teams.map(t=>t.abbreviation);
 const p=loaded.profiles.filter(p=>p.stat==='Rushing Yards'&&/^id:00-\d{7}$/.test(p.playerKey)&&teams.includes(p.team)&&p.records.length>=5&&p.records.at(-1).season===e.cut.season).sort((a,b)=>b.records.length-a.records.length||a.playerKey.localeCompare(b.playerKey))[0];
 if(!p)continue;
 markets.push({id:'acceptance-'+markets.length,eventId:event.id,playerKey:p.playerKey,stat:p.stat,line:50.5,team:p.team,observedAt:snapshotAt,source:'TEST_ONLY_SYNTHETIC_THRESHOLD'});
 if(markets.length===4)break;
}
assert.ok(markets.length>0,'No usable historical player and upcoming event');
const result=researchPublishedNflMarkets({snapshotAt,markets},{rootDir:root,liveDir:dir});
assert.equal(result.status,'NFL_RESEARCH_PREPARED_UNVERIFIED',JSON.stringify({reason:result.reason,historyReason:result.historyReason,rows:result.rows?.map(r=>({reason:r.reason,researchReason:r.researchReason}))}));
assert.equal(result.marketLineVerified,false);assert.equal(result.projection_enabled,false);assert.equal(result.currentRosterVerified,false);
let successful=0;
for(const row of result.rows){
 assert.notEqual(row.researchIndex,null,JSON.stringify({reason:row.reason,researchReason:row.researchReason}));
 const r=result.researches[row.researchIndex].result;
 assert.ok(r.report.historicalReferences.length>0,'Missing historical references');
 assert.deepEqual(Object.keys(r.report.methods),['deepDive','scenarios','traitMatch']);
 assert.equal(r.projection_enabled,false);successful++;
}
console.log('NFL_BRAIN_AUTO_REAL_PASS',JSON.stringify({season:result.nflThrough.season,completedWeek:result.nflThrough.week,eventWeek:result.eventWeek,completedGames:result.scheduleAlignment.completedGames,byeTeams:result.scheduleAlignment.byeTeams,history:result.history,successful,thresholds:'SYNTHETIC_TEST_ONLY',marketLineVerified:false,predictionsEnabled:false}));
