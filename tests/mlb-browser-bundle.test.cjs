'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const sandbox={fetch,Response,TextDecoder,Uint8Array,AbortSignal};
vm.createContext(sandbox);vm.runInContext(fs.readFileSync(require.resolve('../scripts/mlb-browser-bundle.js'),'utf8'),sandbox);
const E=sandbox.mlbResearchEngine;
test('browser bundle matches canonical report and supported fields',()=>{const rows=Array.from({length:5},(_,i)=>({sport:'MLB',playerKey:'mlb:1',playerId:1,name:'Fixture',role:'BATTER',gameId:String(i+1),date:'2026-08-0'+(i+1),team:'147',opp:'111',stats:{plateAppearances:4,atBats:4,hits:1,totalBases:1,homeRuns:0,runs:0,rbi:0,walks:0,strikeouts:1,stolenBases:0}}));const opts={playerKey:'mlb:1',role:'BATTER',stat:'hits',line:1.5,asOf:'2026-09-01'};assert.equal(JSON.stringify(E.run(rows,opts)),JSON.stringify(require('../scripts/mlb-research.cjs').run(rows,opts)));assert.equal(E.fields.BATTER.length+E.fields.PITCHER.length,17);});
test('browser compatible acquisition handles empty schedule without Buffer',async()=>{const x=await E.acquire({team:147,playerId:1,role:'BATTER',fetcher:async()=>new Response('{"dates":[]}'),clock:()=>Date.parse('2026-12-11T12:00:00Z')});assert.equal(x.reason,'NO_ELIGIBLE_UPCOMING_GAME');assert.equal(x.requests,1);});
