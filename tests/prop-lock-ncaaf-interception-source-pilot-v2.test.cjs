const assert=require('node:assert/strict'),{verify}=require('../scripts/prop-lock-ncaaf-interception-source-pilot-v2.cjs');
const ids=[{team:'1',id:'7',names:new Set(['jaydoe']),jerseys:new Set([2])}],rows=[{team:'1',playerId:'7',playerKey:'7',stats:{'Defensive Interceptions':1,'Interception Yards':0}},{team:'1',playerId:'8',playerKey:'8',stats:{}}],s={totals:[1,0,0],players:[['Jay Doe',2,1,0,0]]};
let r=verify('1',s,1,rows,ids);assert.equal(r.reason,'FIELD_TOTALS_AND_IDENTITY_RECONCILED');assert.equal(r.status['Interception TDs'].MISSING_NOT_ZERO,2);
assert.equal(verify('1',s,0,rows,ids).reason,'TEAM_TOTAL_OR_SCHEMA_CONFLICT');
assert.equal(verify('1',s,1,rows,[{...ids[0],jerseys:new Set([3])}]).reason,'SCHOOL_IDENTITY_UNRESOLVED');
assert.equal(verify('1',s,1,[{...rows[0],stats:{'Defensive Interceptions':1,'Interception Yards':3}}],ids).reason,'ARCHIVE_FIELD_CONFLICT');
assert.equal(verify('1',{totals:[1,-2,0],players:[['Jay Doe',2,1,-2,0]]},1,[{...rows[0],stats:{'Defensive Interceptions':1,'Interception Yards':-2}}],ids).reason,'FIELD_TOTALS_AND_IDENTITY_RECONCILED');

const alias={team:'1',sourceName:'Jay Doe',providerName:'JJ Doe',providerId:'7',jersey:2,urls:['https://example.org/official1','https://example.org/official2']};
const alternate=[{...ids[0],names:new Set(['jjdoe'])}];
assert.equal(verify('1',s,1,rows,alternate,[alias]).reason,'FIELD_TOTALS_AND_IDENTITY_RECONCILED');
assert.equal(verify('1',s,1,rows,alternate,[{...alias,providerId:'8'}]).reason,'SCHOOL_IDENTITY_UNRESOLVED');
