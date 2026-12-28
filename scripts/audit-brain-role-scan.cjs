'use strict';
// Offline role-specific acceptance. The source is retained history, never a current assignment.
const assert=require('node:assert/strict');
const {load}=require('./multisport-retained-audit.cjs');
const {createBrain}=require('./prop-lock-brain.cjs');
const {METHODS}=require('./research-evidence-gateway.cjs');
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const asOf='2026-12-26',snapshotAt='2026-12-27T12:00:00Z',observedAt='2026-12-27T11:55:00Z';
const spec=[{sport:'MLB',role:'PITCHER',field:'pitchingRole',stat:'strikeouts'},{sport:'NHL',role:'GOALIE',field:'goalieRole',stat:'saves'}];
const safe=r=>{assert.equal(r.projection_enabled,false);assert.equal(r.marketLineVerified,false);assert.equal(r.calibrationVerified,false);assert.equal(r.overProbability,null);assert.equal(r.underProbability,null);assert.equal(r.combinedScore,null);};
function choose(rows,{role,field}){
 const by=new Map();for(const r of rows){if(r.role!==role||r.date>=asOf)continue;const a=by.get(r.playerKey)??[];a.push(r);by.set(r.playerKey,a);}
 const candidates=[];
 for(const [key,a] of by){
  a.sort((x,y)=>x.date.localeCompare(y.date)||Number(x.gameId)-Number(y.gameId));const last=a.at(-1);let i=a.length-1;while(i>0&&a[i-1].team===last.team)i--;
  const counts=Object.fromEntries(['STARTER','RELIEVER'].map(v=>[v,a.filter(r=>r[field]===v).length]));
  const stint=Object.fromEntries(['STARTER','RELIEVER'].map(v=>[v,a.slice(i).filter(r=>r[field]===v).length]));
  if(stint.STARTER&&stint.RELIEVER)candidates.push({key,last,counts,stint,score:Math.min(stint.STARTER,stint.RELIEVER)});
 }
 candidates.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));assert.ok(candidates.length,'Dual-role player missing');return candidates[0];
}
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const data={},samples=[];
 for(const s of spec){const x=await load(s.sport);assert.ok(x.data?.rows?.length);if(s.sport==='NHL'){assert.equal(x.source,'SPORTSDATAVERSE_NHL_CURRENT_HISTORICAL');assert.equal(x.data.rows.length,73273);assert.equal(x.sourceCounts.recoveredGoalieRows,32);assert.equal(x.sourceCounts.missingTeamRoleSlots,0);assert.equal(x.sourceCounts.traitPeerRows,49965);assert.equal(x.data.traitPeerArchive.status,'VERIFIED_PEER_ARCHIVE');}else assert.equal(x.data.rows.length,70395);data[s.sport]=x.data;samples.push({...s,...choose(x.data.rows,s)});}
 const brain=createBrain(data),workspace=createWorkspace(data),candidates=[],expected=new Map();
 for(const s of samples){
  for(const value of ['STARTER','RELIEVER']){
   const id=s.sport+'-'+value,req={sport:s.sport,playerKey:s.key,stat:s.stat,line:1.5,role:s.role,opponent:s.last.opp,[s.field]:value},direct=brain.research({...req,asOf});
   assert.notEqual(direct.status,'UNAVAILABLE');safe(direct);assert.equal(direct[s.field],value);assert.equal(direct.upcomingRoleConfirmed,false);
   assert.equal(direct.details.deepDive.all.games,s.counts[value]);
   if(s.sport==='NHL'){assert.equal(direct.details.deepDive.roleScope.requestedGoalieRole,value);assert.equal(direct.details.scenarios.roleContext.latestTeamStintRoleGames,s.stint[value]);}
   for(const method of Object.keys(METHODS)){const one=workspace.run({...req,asOf,method});assert.deepEqual(one.detail,direct.details[method]);assert.equal(one[s.field],value);}
   expected.set(id,direct);candidates.push({id,...req});
  }
  const req={sport:s.sport,playerKey:s.key,stat:s.stat,line:1.5,role:s.role,opponent:s.last.opp};
  const omitted=brain.research({...req,asOf});assert.notEqual(omitted.status,'UNAVAILABLE');assert.equal(omitted.details.scenarios.status,s.sport==='MLB'?'PITCHING_ROLE_REQUIRED':'GOALIE_ROLE_REQUIRED');
  expected.set(s.sport+'-UNSPECIFIED',omitted);candidates.push({id:s.sport+'-UNSPECIFIED',...req});
 }
 const bad=[{...candidates[0],id:'BAD_VALUE',pitchingRole:'UNKNOWN'},{...candidates[0],id:'BAD_SPORT',goalieRole:'STARTER'},{...candidates[0],id:'BAD_BASE_ROLE',role:'BATTER'},{...candidates[3],id:'BAD_NULL',goalieRole:null}];
 const duplicate={...candidates[0],id:'DUPLICATE'},scan=brain.scan({asOf,candidates:[...candidates,duplicate,...bad]});
 safe(scan);assert.equal(scan.status,'PARTIAL_SCAN');assert.equal(scan.counts.submitted,11);assert.equal(scan.counts.uniqueResearchExecutions,6);assert.equal(scan.counts.unavailable,4);
 for(const c of candidates){const r=scan.rows.find(x=>x.id===c.id);assert.deepEqual(scan.researches[r.researchIndex].result,expected.get(c.id));const s=spec.find(x=>x.sport===c.sport);if(c[s.field]){assert.equal(r[s.field],c[s.field]);assert.equal(r.roleScopeStatus,'EXPLICIT_HISTORICAL_ROLE');}else assert.equal(r.roleScopeStatus,'ROLE_SELECTION_REQUIRED');assert.equal(r.upcomingRoleConfirmed,false);}
 assert.equal(scan.rows.find(r=>r.id==='DUPLICATE').researchIndex,scan.rows[0].researchIndex);
 for(const c of bad)assert.equal(scan.rows.find(r=>r.id===c.id).researchIndex,null);
 // Supplied pregame intake uses the same scopes, but never verifies a market or future lineup.
 const entries=[...candidates,...bad].map(({id,...c})=>{const s=samples.find(x=>x.sport===c.sport),eventId='TEST-'+c.sport;return {id,event:{sport:c.sport,eventId,teams:[s.last.team,c.opponent],startsAt:'2026-12-27T20:00:00Z',observedAt,source:'TEST_ONLY'},market:{...c,eventId,team:s.last.team,observedAt,source:'TEST_ONLY'}};});
 const slate=brain.researchSlate({snapshotAt,entries});safe(slate);assert.equal(slate.asOf,asOf);assert.equal(slate.counts.accepted,6);assert.equal(slate.counts.withheld,4);assert.equal(slate.researches.length,6);
 for(const c of candidates){const r=slate.rows.find(x=>x.id===c.id);assert.deepEqual(slate.researches[r.researchIndex].result,expected.get(c.id));assert.equal(r.marketLineVerified,false);}
 console.log('BRAIN_ROLE_SCAN_PASS',JSON.stringify({sports:samples.map(s=>({sport:s.sport,playerKey:s.key,observedRoleGames:s.counts,latestTeamRoleGames:s.stint})),explicitRoles:4,missingRolesGuarded:2,invalidRows:4,duplicateReused:1,methodParity:12,slateParity:6,providerRequests:0,paidRequests:0,predictionsEnabled:false,currentRolesVerified:false}));
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
