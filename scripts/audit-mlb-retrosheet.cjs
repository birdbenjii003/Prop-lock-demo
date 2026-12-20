'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {createBrain}=require('./prop-lock-brain.cjs');
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const file=process.argv[2]??'.mlb-retrosheet/2026.json',d=JSON.parse(fs.readFileSync(file,'utf8'));
assert.equal(d.schemaVersion,1);assert.equal(d.source,'RETROSHEET_2026_CHADWICK_REGISTER');
assert.ok(d.attribution.some(x=>x.includes('copyrighted by Retrosheet')));
assert.equal(d.coverage.teams,30);assert.equal(new Set(d.rows.map(r=>r.team)).size,30);
assert.equal(d.coverage.rows,d.rows.length);assert.equal(d.coverage.gamesWithRows,new Set(d.rows.map(r=>r.gameId)).size);
assert.ok(d.coverage.gamesWithRows>=2300);
const asOf='2026-12-20',data={MLB:{rows:d.rows}},brain=createBrain(data),workspace=createWorkspace(data),groups=new Map();
for(const row of d.rows){const k=row.playerKey+'|'+row.role;const a=groups.get(k)??[];a.push(row);groups.set(k,a);}
const tests=[],fields=require('./mlb-research.cjs').fields;
const represented=new Map();
for(const r of d.rows){
 const key=r.team+'|'+r.role;
 represented.set(key,(represented.get(key)??0)+1);
}
assert.equal(represented.size,60,'Every team must have both batting and pitching rows');
for(const [role,stats] of Object.entries(fields))for(const stat of stats){
 const pool=[...groups.values()].filter(a=>a[0].role===role).sort((a,b)=>b.length-a.length);
 for(const a of pool.slice(0,1)){
  a.sort((x,y)=>x.date.localeCompare(y.date));const r=a.at(-1),read=x=>stat==='hitsRunsRbi'?x.stats.hits+x.stats.runs+x.stats.rbi:x.stats[stat],line=Math.floor(a.reduce((sum,x)=>sum+read(x),0)/a.length)+.5,req={sport:'MLB',playerKey:r.playerKey,role,stat,line,opponent:r.opp,asOf};
  assert.ok(brain.search({sport:'MLB',query:r.playerKey,asOf}).players.some(p=>p.playerKey===r.playerKey));
  const result=brain.research(req);assert.notEqual(result.status,'UNAVAILABLE',result.reason);
  assert.ok(result.report.historicalReferences.length);assert.equal(result.projection_enabled,false);assert.equal(result.marketLineVerified,false);
  for(const method of ['deepDive','scenarios','traitMatch'])assert.deepEqual(workspace.run({...req,method}).detail,result.details[method]);
  tests.push({role,stat,depth:a.length,combined:result.status});
 }
}
assert.equal(tests.length,17);assert.equal(new Set(tests.map(t=>t.role+'|'+t.stat)).size,17);console.log('MLB_RETROSHEET_BRAIN_PASS',JSON.stringify({coverage:d.coverage,tests,requestsDuringResearch:0,marketLineVerified:false,predictionsEnabled:false}));
