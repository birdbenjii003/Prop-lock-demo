'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {nbaProviderFetch}=require('./nba-provider');
const {nbaGameContext}=require('./nba-game-context');
const {nbaInjuryCandidateBridge}=require('./nba-injury-candidate-bridge');
async function main(){
 const {candidate,fetchedAt}=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
 const teams=[...new Set(candidate.groups.filter(g=>g.reportSubmitted&&g.entries.length).map(g=>g.team))].slice(0,4);
 const results=[];
 for(const team of teams){
  try{
   const [roster,schedule]=await Promise.all([nbaProviderFetch(team,'roster'),nbaProviderFetch(team,'schedule')]);
   const now=Date.now();
   const profile={sport:'NBA',source:'historical',playerKey:'nba:'+roster.players[0].id,name:roster.players[0].name,team};
   const context=nbaGameContext(profile,roster,schedule,{now});
   if(context.status!=='MATCHED_SOURCE_CONTEXT'){results.push({team,reason:context.reason});continue;}
   const result=nbaInjuryCandidateBridge(candidate,schedule,context,roster,{now,fetchedAt});
   if(result.status!=='CANDIDATE_MATCHED'){results.push({team,reason:result.reason});continue;}
   assert.equal(result.publicationEnabled,false);
   assert.equal(result.snapshot.gameId,context.game.id);
   assert.equal(result.snapshot.reportSubmitted,true);
   assert.ok(result.snapshot.entries.every(e=>roster.players.some(p=>p.id===e.playerId&&p.name===e.name)));
   results.push({team,status:result.status,rows:result.snapshot.entries.length});
  }catch(error){results.push({team,reason:String(error.message).slice(0,160)});}
 }
 console.log(JSON.stringify({results,attemptedTeams:teams.length,publicationEnabled:false}));
 assert.ok(results.some(r=>r.status==='CANDIDATE_MATCHED'&&r.rows>0),'No real nonempty team report passed every gate');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
