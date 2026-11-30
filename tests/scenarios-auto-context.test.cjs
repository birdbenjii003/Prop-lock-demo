'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const now=Date.parse('2026-11-30T12:00:00Z');
const ctx=vm.createContext({AbortController,setTimeout,clearTimeout,URLSearchParams});
for(const name of ['scenarios-roster-identity','scenarios-identity-bridge','scenarios-game-weather','scenarios-auto-context'])vm.runInContext(fs.readFileSync('scripts/'+name+'.js','utf8'),ctx);
const p={source:'imported',sport:'NFL',playerKey:'id:00-0031234',name:'Test Player',team:'GB',position:'QB'};
const csv='gsis_id,espn_id,display_name,position\n00-0031234,123,Test Player,QB';
const roster={athletes:[{items:[{id:'123',fullName:'Test Player',position:{abbreviation:'QB'}}]}]};
const schedule={events:[{id:'1',competitions:[{date:'2026-12-01T12:00:00Z',status:{type:{state:'pre'}},competitors:[{team:{abbreviation:'GB'},homeAway:'home'},{team:{abbreviation:'CHI'},homeAway:'away'}],venue:{fullName:'Lambeau Field',indoor:false}}]}]};
function fixture({badRoster=false,badWeather=false}={}){
 let calls=[],time=now;
 const fetcher=async url=>{
  calls.push(url);
  const value=url.includes('players.csv')?csv:url.includes('/roster')?JSON.stringify(badRoster?{athletes:[]}:roster):url.includes('scoreboard')?JSON.stringify(schedule):JSON.stringify({hourly:{time:[Date.parse('2026-12-01T12:00:00Z')/1000],temperature_2m:[35],wind_speed_10m:[12]}});
  return {ok:!(badWeather&&url.includes('open-meteo')),status:503,text:async()=>value};
 };
 return {client:ctx.scenarioAutoContextClient(fetcher,s=>s.split('\n').map(r=>r.split(',')),()=>time),calls,advance:n=>time+=n};
}
test('verified identity gates schedule and forecast',async()=>{
 const {client,calls}=fixture();const r=await client.load(p);
 assert.equal(r.status,'TEAM_CONTEXT_CORROBORATED');assert.equal(r.forecast.temperatureF,35);assert.equal(r.projection_enabled,false);assert.equal(calls.length,4);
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
 const {client,calls,advance}=fixture();await Promise.all([client.load(p),client.load(p)]);assert.equal(calls.length,4);
 await client.load(p);assert.equal(calls.length,4);advance(900001);await client.load(p);assert.equal(calls.length,7);
});
test('demo and name-only profiles never fetch',async()=>{
 const {client,calls}=fixture();await client.load({...p,source:'demo'});await client.load({...p,playerKey:'name:test'});assert.equal(calls.length,0);
});
test('other player cannot reuse cached context',async()=>{
 const {client}=fixture();await client.load(p);assert.equal(client.peek({...p,playerKey:'id:00-0039999'}),null);
});
