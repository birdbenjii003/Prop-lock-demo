'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {playMatch,auditPlayRows,boxAudit,run}=require('../scripts/prop-lock-ncaaf-cfbd-identity.cjs');
const identity={gameId:'123',season:2025,home:'1',away:'2',homeLabel:'Team A',awayLabel:'Team B'};
const athlete={gameId:'123',playerId:'9',team:'1',opponent:'2',completed:true,name:'John Doe',stats:{'Defensive Interceptions':1}};
const row={gameId:123,season:2025,team:'Team A',opponent:'Team B',athleteName:'John Doe',athleteId:'9',playId:'11',period:2,clock:{minutes:5,seconds:1},statType:'Interception',stat:1};
const play={id:'11',period:{number:2},clock:{displayValue:'5:01'}},raw={drives:{previous:[{plays:[play]}]}};
test('play identity requires exact period and clock',()=>{assert.equal(playMatch(play,row),true);assert.equal(playMatch(play,{...row,period:3}),false);assert.equal(playMatch(play,{...row,clock:{minutes:5,seconds:2}}),false);});
test('rare row requires exact athlete, name, team, play, and rejects duplicate evidence',()=>{
 const a=auditPlayRows([row,row,{...row,athleteId:'8'}],identity,[athlete],raw);
 assert.equal(a.rareFullMatch,1);assert.equal(a.rareDuplicate,1);assert.equal(a.withheld.PLAYER_ID_NAME_TEAM_MISMATCH,1);
 assert.throws(()=>auditPlayRows([{...row,gameId:124}],identity,[athlete],raw),/SCOPE/);
});
test('box comparison requires explicit values; missing is never zero',()=>{
 const external=[{id:123,teams:[{team:'Team A',homeAway:'home',categories:[{name:'interceptions',types:[{name:'INT',athletes:[{id:'9',name:'John Doe',stat:'1'}]},{name:'TD',athletes:[{id:'9',name:'John Doe',stat:'0'}]}]}]},{team:'Team B',homeAway:'away',categories:[]}]}];
 const a=boxAudit(external,identity,[athlete]);assert.equal(a.matchedValues,1);assert.equal(a.missingEspnValue,1);assert.equal(a.conflictingValues,0);
});
test('missing secret aborts before any fetch',async()=>{await assert.rejects(run({fetcher:()=>{throw Error('FETCH_FORBIDDEN');}}),/SECRET/);});
