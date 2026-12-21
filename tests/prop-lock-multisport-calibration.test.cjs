'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {nflRows,normalize,buildCases,evaluate,audit}=require('../scripts/prop-lock-multisport-calibration.cjs');
const day=d=>new Date(Date.UTC(2025,0,d+1)).toISOString().slice(0,10);
const stats={points:20,rebounds:5,assists:3,threes:2,steals:1,blocks:0,turnovers:2};
const fixtures=(sport,p,d)=>{
 const gameId=String(d*100+Math.floor(p/5)+1),playerId=String(p+1),date=day(d),team='108',opp='109';
 if(sport==='NFL')return {playerKey:'id:00-'+String(p+1).padStart(7,'0'),team:['ATL','BUF','DAL','GB','KC'][Math.floor(p/5)],opp:['CHI','BAL','DEN','HOU','LAC'][Math.floor(p/5)],season:2023+Math.floor(d/18),week:d%18+1,stats:{'Passing Yards':{value:100+(d+p)%10,volume:20},'Passing Attempts':{value:20,volume:20},'Rushing Yards':{value:0,volume:0}}};
 if(sport==='MLB')return {sport,playerId:p+1,playerKey:'mlb:'+playerId,gameId,date,team,opp,name:'Fixture',role:'BATTER',stats:{plateAppearances:4,atBats:4,hits:1+d%2,totalBases:2+d%2,homeRuns:0,runs:1,rbi:1,walks:0,strikeouts:1,stolenBases:0}};
 if(sport==='NHL')return {sport,playerId:p+1,playerKey:'nhl:'+playerId,gameId,date,team,opp,role:'SKATER',seconds:1000,stats:{goals:1,assists:d%2,points:1+d%2,shots:3,hits:2,blockedShots:1,penaltyMinutes:0,powerPlayGoals:0}};
 if(sport==='NCAAB')return {sport,provider:'ESPN',playerId,playerKey:'ncaab:espn:'+playerId,gameId,date,team,opponent:opp,completed:true,minutes:30,...stats,points:20+d%3};
 return {sport,provider:'ESPN',playerId,playerKey:'ncaaf:espn:'+playerId,gameId,date,team,opponent:opp,completed:true,stats:{'Passing Yards':200+d%3,'Passing Attempts':25,'Rushing Yards':-2,'Carries':3}};
};
const rows=sport=>Array.from({length:25},(_,p)=>Array.from({length:54},(_,d)=>fixtures(sport,p,d))).flat();
test('five sport adapters and time-safe calibration preserve weekly, role and signed-stat contracts',()=>{
 for(const sport of ['NFL','MLB','NHL','NCAAB','NCAAF']){
  const data={rows:rows(sport)},x=buildCases(sport,data);assert.ok(x.cases.length,sport);
  assert.ok(x.cases.every(r=>r.priorThrough<r.period&&r.line%1!==0.5&&r.actual!==r.line));
  const a=audit(sport,data);assert.equal(a.status,'RETROSPECTIVE_BENCHMARK_MEASURED',sport);assert.ok(a.results.some(r=>r.metrics?.baselineMAE!==null&&r.metrics));
  assert.equal(a.projection_enabled,false);assert.equal(a.calibrationVerified,false);assert.equal(a.marketLineVerified,false);assert.equal(a.independentHoldout,false);
  assert.ok(!JSON.stringify(a).includes('Fixture'));
  if(sport==='NFL')assert.ok(!x.cases.some(r=>r.stat==='Rushing Yards'));
  if(sport==='NCAAF')assert.ok(x.cases.some(r=>r.stat==='Rushing Yards'&&r.actual===-2));
 }
});
test('target exposure, result and same-day games do not influence that day estimates',()=>{
 const r=rows('MLB'),x=buildCases('MLB',{rows:r}),date=day(45),period=Date.parse(date)/86400000;
 const y=buildCases('MLB',{rows:r.map(a=>a.date===date?{...a,stats:{...a.stats,plateAppearances:10,atBats:10,hits:5,totalBases:8}}:a)});
 const pick=a=>a.cases.filter(r=>r.stat==='hits'&&r.period===period);
 assert.equal(pick(x).length,pick(y).length);assert.ok(pick(x).length>0);
 for(let i=0;i<pick(x).length;i++){const a=pick(x)[i],b=pick(y)[i];assert.notEqual(a.actual,b.actual);for(const k of ['baseline','usage','line','rawProbability','priorThrough'])assert.equal(a[k],b[k]);}
 const one=r.filter(a=>a.playerId===1),extra={...one.find(a=>a.date===date),gameId:'99999'};
 const z=buildCases('MLB',{rows:[...one,extra]}).cases.filter(r=>r.stat==='hits'&&r.period===period);assert.equal(z.length,2);assert.equal(z[0].baseline,z[1].baseline);
});
test('role ambiguity, invalid rows, missing stats and duplicate appearances are not zeros',()=>{
 const b=fixtures('MLB',0,0),p={...b,role:'PITCHER',pitchingRole:null,stats:{outs:18,battersFaced:24,strikeouts:5,hitsAllowed:4,walksAllowed:1,earnedRuns:2}};
 assert.equal(normalize('MLB',{rows:[p]}).issues.unknownRole,1);
 assert.equal(normalize('MLB',{rows:[b,{...b}]}).rows.length,0);
 const a=fixtures('NCAAF',0,0);assert.equal(normalize('NCAAF',{rows:[a]}).rows.length,4);
 const nh=fixtures('NHL',0,0);assert.equal(normalize('NHL',{rows:[{...nh,seconds:0}]}).rows.length,0);
 const sparse=audit('NCAAF',{rows:[a]});assert.equal(sparse.status,'INSUFFICIENT_CALIBRATION_COVERAGE');assert.ok(sparse.results.every(x=>x.metrics===null));
});
test('raw NFL parser does not inspect future eligibility; calibration fit ignores holdout outcomes',()=>{
 const header='player_display_name,player_id,recent_team,opponent_team,season,week,season_type,attempts,passing_yards,rushing_yards,receiving_yards,receptions,targets,passing_tds,rushing_tds,receiving_tds,passing_interceptions,carries';
 const raw=header+'\nFixture,00-0000001,ATL,CHI,2025,1,REG,1,3,0,0,0,0,0,0,0,0,0\n';
 const x=nflRows(raw,fs.readFileSync('index.html','utf8'));assert.equal(x.length,1);assert.ok(normalize('NFL',{rows:x}).rows.some(a=>a.stat==='Passing Yards'));
 const cases=buildCases('MLB',{rows:rows('MLB')}).cases;
 const a=evaluate(cases),b=evaluate(cases.map(r=>r.phase==='HOLDOUT'?{...r,actual:100,outcome:1}:r));
 assert.deepEqual(a.map(r=>r.metrics?.reliability.map(x=>x.probability)),b.map(r=>r.metrics?.reliability.map(x=>x.probability)));
 assert.deepEqual(a.map(r=>r.metrics?.intervalWidth),b.map(r=>r.metrics?.intervalWidth));
});
