'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {nbaHistoryFoundation}=require('./nba-history-foundation');
const rows=JSON.parse(fs.readFileSync('nba-audit/normalized.json','utf8'));
const source=JSON.parse(fs.readFileSync('nba-audit/source.json','utf8'));
const quarantined=JSON.parse(fs.readFileSync('nba-audit/quarantine.json','utf8'));
assert.equal(source.skipped.missing_minutes,quarantined.length);
assert.equal(source.rows,rows.length);
const missingRate=quarantined.length/Math.max(1,rows.length+quarantined.length);
console.log('Missing minutes:',quarantined.length,'rate:',missingRate);
assert.ok(missingRate<=0.005,'Missing minutes exceed provisional 0.5% audit tolerance');
const r=nbaHistoryFoundation(rows);
const teams=new Set(rows.map(x=>x.team)),players=new Set(rows.map(x=>x.playerId)),games=new Map();
for(const x of rows){
 const g=games.get(x.gameId)||{date:x.date,teams:new Set(),pairs:new Set()};
 assert.equal(g.date,x.date,'Conflicting game date');
 g.teams.add(x.team);g.pairs.add(x.team+':'+x.opponent);games.set(x.gameId,g);
}
for(const g of games.values()){
 assert.equal(g.teams.size,2,'Missing game side');
 assert.equal(g.pairs.size,2,'Conflicting opponent');
 const [a,b]=g.teams;assert.ok(g.pairs.has(a+':'+b)&&g.pairs.has(b+':'+a),'Nonreciprocal opponent');
}
assert.equal(r.status,'NORMALIZED_HISTORY');assert.equal(r.issues.invalid,0);assert.equal(r.issues.duplicate,0);assert.equal(r.acceptedGames,rows.length);
assert.equal(teams.size,30);assert.ok(players.size>=400);assert.ok(games.size>=1200);assert.ok(rows.length>=20000);
const report={status:'SOURCE_SCHEMA_AND_COVERAGE_PASS',source,missingMinutesRate:missingRate,quarantinedRows:quarantined.length,teams:teams.size,players:players.size,games:games.size,playerGames:r.acceptedGames,profiles:r.profiles.length,issues:r.issues,limitations:['No independent final-score corroboration','One historical season only','No current roster or live feed verification','Missing-minute observations excluded; player-level completeness not established','Not approved for publication']};
fs.writeFileSync('nba-audit/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
