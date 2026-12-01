'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nbaCsvRows,nbaNormalizeSourceCsv}=require('../scripts/nba-history-csv');
const {nbaHistoryFoundation}=require('../scripts/nba-history-foundation');
const teams='ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' ');
const header='game_id,game_date,season_type,player_id,player,team,opponent,did_not_play,minutes,pts,trb,ast,fg3m,stl,blk,tov';
function fixture(){
 const rows=[header];
 for(let g=0;g<1200;g++){const a=teams[g%30],b=teams[(g+1)%30];for(let side=0;side<2;side++)for(let p=0;p<10;p++){const t=side?b:a,opp=side?a:b;rows.push([g+1,'2025-11-01','Regular Season',teams.indexOf(t)*20+p+(side?10:0)+1,'"Player, Example"',t,opp,'false','30:30',20,5,4,2,1,0,2].join(','));}}
 return rows.join('\n');
}
test('CSV quotes, commas and line endings',()=>{assert.deepEqual(nbaCsvRows('a,b\r\n"x,y","a""b"\r\n'),[['a','b'],['x,y','a"b']]);assert.throws(()=>nbaCsvRows('"bad'));});
test('coverage and valid clock minutes',()=>{const a=nbaNormalizeSourceCsv(fixture());assert.equal(a.teams,30);assert.equal(a.games,1200);assert.equal(a.rows.length,24000);assert.equal(a.rows[0].minutes,30.5);assert.equal(nbaHistoryFoundation(a.rows).issues.invalid,0);});
test('reject incomplete coverage and malformed values',()=>{assert.throws(()=>nbaNormalizeSourceCsv(header));assert.throws(()=>nbaNormalizeSourceCsv(fixture().replace('30:30','30:60')));});
test('blank minutes quarantined, not zero',()=>{const a=nbaNormalizeSourceCsv(fixture().replace('30:30',''));assert.equal(a.quarantine.length,1);assert.equal(a.rows.length,23999);});
