'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const now=Date.parse('2026-11-30T12:00:00Z');
const ctx=vm.createContext({AbortController,setTimeout,clearTimeout,URLSearchParams});
for(const name of ['scenarios-roster-identity','scenarios-identity-bridge','scenarios-game-weather','scenarios-injury-context','scenarios-auto-context','scenarios-report'])vm.runInContext(fs.readFileSync('scripts/'+name+'.js','utf8'),ctx);
const p={source:'imported',sport:'NFL',playerKey:'id:00-0031234',name:'Test Player',team:'GB',position:'QB'};
const csv='gsis_id,espn_id,display_name,position\n00-0031234,123,Test Player,QB';
const roster={athletes:[{items:[{id:'123',fullName:'Test Player',position:{abbreviation:'QB'}}]}]};
const snapshot={schemaVersion:1,sport:'NFL',type:'injuries',source:'ESPN',fetchedAt:new Date(now).toISOString(),teamsReported:['GB'],count:1,injuries:[{espnId:'123',team:'GB',displayName:'Test Player',designation:'Questionable',rosterEvidence:'ROSTER_MATCH',espnIdEvidence:'ATHLETE_PROFILE_LINK'}]};
const schedule={events:[{id:'1',competitions:[{date:'2026-12-01T12:00:00Z',status:{type:{state:'pre'}},competitors:[{team:{abbreviation:'GB'},homeAway:'home'},{team:{abbreviation:'CHI'},homeAway:'away'}],venue:{fullName:'Lambeau Field',indoor:false}}]}]};
function fixture({badRoster=false,badWeather=false}={}){
 let calls=[],time=now;
 const fetcher=async url=>{
  calls.push(url);
  const value=url.includes('nfl_injuries.json')?JSON.stringify(snapshot):url.includes('players.csv')?csv:url.includes('/roster')?JSON.stringify(badRoster?{athletes:[]}:roster):url.includes('scoreboard')?JSON.stringify(schedule):JSON.stringify({hourly:{time:[Date.parse('2026-12-01T12:00:00Z')/1000],temperature_2m:[35],wind_speed_10m:[12]}});
  return {ok:!(badWeather&&url.includes('open-meteo')),status:503,text:async()=>value};
 };
 return {client:ctx.scenarioAutoContextClient(fetcher,s=>s.split('\n').map(r=>r.split(',')),()=>time),calls,advance:n=>time+=n};
}
test('verified identity gates schedule and forecast',async()=>{
 const {client,calls}=fixture();const r=await client.load(p);
 assert.equal(r.status,'TEAM_CONTEXT_CORROBORATED');assert.equal(r.forecast.temperatureF,35);assert.equal(r.projection_enabled,false);assert.equal(calls.length,5);
});
test('unverified roster prevents schedule request',async()=>{
 const {client,calls}=fixture({badRoster:true});const r=await client.load(p);
 assert.equal(r.status,'UNAVAILABLE');assert.equal(r.game,null);assert.equal(calls.length,2);
});
test('weather failure preserves schedule evidence',async()=>{
 const {client}=fixture({badWeather:true});const r=await client.load(p);
 assert.equal(r.status,'TEAM_CONTEXT_CORROBORATED');assert.equal(r.forecast.status,'FORECAST_UNAVAILABLE');
});
test('cache and concurrent request reuse',async()=>{
 const {client,calls,advance}=fixture();await Promise.all([client.load(p),client.load(p)]);assert.equal(calls.length,5);
 await client.load(p);assert.equal(calls.length,5);advance(900001);await client.load(p);assert.equal(calls.length,9);
});
test('demo and name-only profiles never fetch',async()=>{
 const {client,calls}=fixture();await client.load({...p,source:'demo'});await client.load({...p,playerKey:'name:test'});assert.equal(calls.length,0);
});
test('other player cannot reuse cached context',async()=>{
 const {client}=fixture();await client.load(p);assert.equal(client.peek({...p,playerKey:'id:00-0039999'}),null);
});

test('injury snapshot is linked by roster identity and stays contextual',async()=>{
 const {client}=fixture();const r=await client.load(p);
 assert.equal(r.injury.player.designation,'Questionable');assert.equal(r.injury.projection_enabled,false);
});
test('stale snapshot and mismatched names are rejected',()=>{
 const identity={status:'ID_CORROBORATED',team:'GB',gsisId:'00-0031234',espnId:'123',checkedAt:new Date(now).toISOString()};
 assert.equal(ctx.scenarioInjuryContext({...snapshot,fetchedAt:new Date(now-21600001).toISOString()},identity,p,roster,now).status,'UNAVAILABLE');
 const wrong={...snapshot,injuries:[{...snapshot.injuries[0],displayName:'Wrong Player'}]};
 assert.equal(ctx.scenarioInjuryContext(wrong,identity,p,roster,now).player,null);
});
test('duplicate injury IDs cannot be linked',()=>{
 const identity={status:'ID_CORROBORATED',team:'GB',gsisId:'00-0031234',espnId:'123',checkedAt:new Date(now).toISOString()};
 const duplicate={...snapshot,count:2,injuries:[snapshot.injuries[0],snapshot.injuries[0]]};
 assert.equal(ctx.scenarioInjuryContext(duplicate,identity,p,roster,now).player,null);
});

test('unified report identifies opposite sides and preserves assumptions',()=>{
 const study={scenarios:[{label:'Ahead',estimate:60},{label:'Behind',estimate:40},{label:'Competitive',estimate:50}],failurePoint:{requiredOpportunities:10,type:'Carries'}};
 const before=JSON.stringify(study);
 const report=Object.fromEntries(ctx.scenarioReport(study,{status:'UNAVAILABLE',reason:'No schedule'},50));
 assert.match(report['Conditional evidence'],/opposite sides/);
 assert.equal(report['Above line under assumptions'],'Ahead');
 assert.equal(report['Below line under assumptions'],'Behind');
 assert.equal(report['Equal to line under assumptions'],'Competitive');
 assert.match(report['Game, weather and injury evidence'],/No schedule/);
 assert.equal(JSON.stringify(study),before);
});
test('unified report exposes missing evidence and escapes provider text',()=>{
 const html=ctx.scenarioReportHtml({scenarios:[]},{status:'UNAVAILABLE',reason:'<script>bad</script>'},50,s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'));
 assert.match(html,/Insufficient evidence/);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/not probabilities/);
});
