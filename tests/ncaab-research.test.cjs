'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createResearch}=require('../scripts/ncaab-research.cjs');
const {NBA_STATS}=require('../scripts/nba-history-foundation');
const rows=[];
for(let p=1;p<=7;p++)for(let i=0;i<11;i++){
 const team=p===1?'1':'2',opponent=i<5?'8':'9',playerId=String(p);
 rows.push({sport:'NCAAB',provider:'ESPN',playerId,playerKey:'ncaab:espn:'+p,name:'Fixture '+p,gameId:String(1000+p*100+i),date:'2025-11-'+String(i+1).padStart(2,'0'),team,opponent,venueSide:i%2?'home':'away',completed:true,minutes:30,points:12,rebounds:4,assists:3,threes:2,steals:1,blocks:1,turnovers:2});
}
const opts={playerKey:'ncaab:espn:1',stat:'Points',line:11.5,asOf:'2025-11-11',opponent:'9'};
test('all 11 stats in three research methods; historical peer gate and conditional minutes',()=>{
 const engine=createResearch(rows);
 for(const stat of Object.keys(NBA_STATS)){
  const q=engine.run({...opts,stat,line:1.5,customMinutes:20});assert.ok(q.deepDive&&q.scenarios&&q.traitMatch);assert.equal(q.deepDive.currentTeam.games,10);assert.equal(q.deepDive.headToHead.games,5);assert.equal(q.traitMatch.status,'DESCRIPTIVE_TRAIT_MATCH');assert.equal(q.traitMatch.peerSample.appearances,30);assert.equal(q.traitMatch.peerSample.players,6);assert.equal(q.traitMatch.peerFunnel.traitMatched,30);assert.equal(q.traitMatch.peerFunnel.opponentAppearances,30);assert.equal(q.scenarios.references.length,4);assert.equal(q.projection_enabled,false);assert.equal(q.overProbability,null);assert.equal(q.adjustedRange,null);assert.equal(q.evidenceDependence.combinedScore,null);
 }
 const q=engine.run({...opts,customMinutes:20});assert.equal(q.deepDive.currentTeam.average,12);assert.equal(q.scenarios.references.at(-1).estimate,8);assert.ok(q.flags.includes('HISTORICAL_CONDITIONAL_DISAGREEMENT'));
});
test('strict date cutoff and team boundary',()=>{
 const changed=rows.map(r=>r.date===opts.asOf?{...r,team:'7',points:99}:r);
 assert.deepEqual(createResearch(rows).run(opts),createResearch(changed).run(opts));
 const transfer=rows.map(r=>r.playerKey===opts.playerKey&&r.date>='2025-11-09'?{...r,team:'3'}:r);
 const q=createResearch(transfer).run(opts);assert.equal(q.deepDive.all.games,10);assert.equal(q.deepDive.currentTeam.games,2);assert.equal(q.deepDive.currentTeam.average,null);assert.equal(q.scenarios.references.length,0);assert.equal(q.traitMatch.peerSample.average,null);assert.equal(q.deepDive.usage.verifiedRole,false);
});
test('sparse samples, absent opponent, duplicate history and invalid inputs',()=>{
 const engine=createResearch(rows),q=engine.run({...opts,asOf:'2025-11-04',opponent:null});assert.equal(q.deepDive.currentTeam.average,null);assert.equal(q.traitMatch.status,'OPPONENT_UNAVAILABLE');assert.equal(q.scenarios.range,null);
 assert.equal(engine.run({...opts,customMinutes:41}).reason,'INVALID_INPUT');assert.equal(engine.run({...opts,opponent:'1'}).reason,'OPPONENT_EQUALS_LAST_TEAM');
 assert.equal(createResearch([...rows,rows[0]]).run(opts).reason,'DUPLICATE_APPEARANCE');
});

test('bounded audit includes ready and sparse players for 11 stats',()=>{
 const sparse=rows.filter(r=>r.playerId==='7'&&r.date<'2025-11-04').map(r=>({...r,playerId:'8',playerKey:'ncaab:espn:8',team:'3'}));
 const result=require('../scripts/ncaab-research-audit.cjs').audit([...rows,...sparse],[{gameId:'1110',date:'2025-11-11',team:'1',opponent:'9'}]);assert.equal(result.linkedContexts.length,1);assert.equal(result.linkedContexts[0].stats.Points.ready,1);
 assert.equal(Object.keys(result.results).length,11);assert.ok(result.readyPlayers>0&&result.sparsePlayers>0);assert.ok(Object.values(result.results).every(b=>b.ready+b.sparse===b.reports));assert.equal(Object.keys(result.peerDiagnostic).length,11);for(const b of Object.values(result.peerDiagnostic))assert.equal(b.evaluated,b.peerReady+b.playerTraitsMissing+b.opponentGamesBelow5+b.baselineEmpty+b.featuresEmpty+b.workloadEmpty+b.traitEmpty+b.matchedBelowGate);
});

test('chronological reference grading pairs peer estimates with the same held-out actuals',()=>{
 const {backtest,score}=require('../scripts/ncaab-reference-backtest.cjs');const q=backtest(rows,[{gameId:'1110',date:'2025-11-11',team:'1',opponent:'9'}]);assert.equal(q.evaluated,7);assert.equal(q.stats.Points.all.currentTeam.mae,0);assert.equal(q.stats.Points.pairedPeer.n,7);assert.equal(q.stats.Points.pairedPeer.metrics.baseline.mae,0);assert.equal(q.stats.Points.pairedPeer.metrics.peerAverage.mae,0);assert.equal(q.stats.Points.pairedPeer.status,'SMALL_SAMPLE_ONLY');assert.equal(q.productionEnabled,false);assert.equal(q.calibrationVerified,false);assert.deepEqual(score([{estimate:2,actual:4},{estimate:6,actual:4}]),{n:2,mae:2,bias:0,rmse:2});
 const changed=rows.map(r=>r.playerKey==='ncaab:espn:1'&&r.date==='2025-11-11'?{...r,points:14}:r);const z=backtest(changed);assert.equal(z.stats.Points.pairedPeer.metrics.baseline.mae,2/7);assert.equal(z.stats.Points.pairedPeer.metrics.peerAverage.mae,2/7);assert.equal(z.stats.Points.pairedPeer.n,7);
});

test('range audit excludes same-date and future residuals and uses identical evaluation cases',()=>{
 const {buildCases,intervalFor,grade}=require('../scripts/ncaab-range-audit.cjs');const opt={minCases:2,minGames:2,minPlayers:2};
 const base=[{date:'2025-11-01',gameId:'1',playerKey:'a',estimate:10,actual:8},{date:'2025-11-02',gameId:'2',playerKey:'b',estimate:10,actual:12}];const target={date:'2025-11-03',gameId:'3',playerKey:'a',estimate:10,actual:20,observedLow:9,observedHigh:11};
 assert.deepEqual(intervalFor([...base,{...target,actual:1000},{...target,date:'2025-11-04',actual:2000}],target,opt),{low:8,high:12,trainingCases:2});assert.equal(intervalFor(base,target),null);
 const q=grade([...base.map(x=>({...x,observedLow:0,observedHigh:20})),target],opt);assert.equal(q.evaluated,1);assert.equal(q.empirical.above,1);assert.equal(q.observedRange.inside,0);assert.equal(q.empirical.meanWidth,4);
 const cases=buildCases(rows).Points;const changed=buildCases(rows.map(r=>r.date==='2025-11-11'?{...r,points:99}:r)).Points;assert.equal(cases.length,21);assert.deepEqual(changed.map(x=>x.estimate),cases.map(x=>x.estimate));assert.ok(changed.some((x,i)=>x.actual!==cases[i].actual));
});

test('shooting opportunity volume uses only prior current-team games and never invents missing attempts',()=>{
 const enriched=rows.map(r=>({...r,shooting:{fgMade:5,fgAttempts:r.date<'2025-11-06'?10:15,threeMade:2,threeAttempts:5,ftMade:0,ftAttempts:2}}));
 const q=createResearch(enriched).run(opts),v=q.deepDive.usage.shootingVolume;
 assert.equal(v.currentTeam.attempts.fieldGoals,12.5);assert.equal(v.currentTeam.attempts.twos,7.5);assert.equal(v.currentTeam.conversion.fieldGoals,.4);assert.equal(v.recent5.per40.fieldGoals,20);assert.equal(v.headToHead.games,5);assert.equal(v.headToHead.attempts.fieldGoals,15);assert.ok(Math.abs(v.per40Change.fieldGoals-20/3)<1e-10);assert.equal(v.teamUsageRate,null);assert.equal(v.shotQuality,null);
 const missing=enriched.map(r=>r.playerKey===opts.playerKey&&r.date==='2025-11-01'?{...r,shooting:undefined}:r);assert.equal(createResearch(missing).run(opts).deepDive.usage.shootingVolume.currentTeam.attempts,null);
 const future=enriched.map(r=>r.date===opts.asOf?{...r,shooting:{...r.shooting,fgAttempts:100}}:r);assert.deepEqual(createResearch(future).run(opts),q);
});

test('opponent game context correlates with requested stat, groups actual games and excludes future rows',()=>{
 const games=[];for(let i=0;i<6;i++)for(let p=1;p<=10;p++){const team=p<=5?'1':'2',r=rows[0];games.push({...r,playerId:String(p),playerKey:'ncaab:espn:'+p,gameId:String(2000+i),date:'2025-11-'+String(i+1).padStart(2,'0'),team,opponent:team==='1'?'2':'1',venueSide:team==='1'?'home':'away',points:team==='1'?12:9,threes:2,assists:team==='1'?3:2});}
 const input={playerKey:'ncaab:espn:1',line:11.5,asOf:'2025-11-06',opponent:'2',stat:'Points'};const q=createResearch(games).run(input),x=q.traitMatch.opponentGameContext;
 assert.equal(x.all.games,5);assert.equal(x.all.allowed.average,60);assert.equal(x.all.produced.average,45);assert.equal(x.away.games,5);assert.equal(x.home.allowed,null);assert.equal(x.officialTeamTotals,false);assert.equal(x.defensiveEfficiency,null);
 assert.equal(createResearch(games).run({...input,stat:'Points + Assists'}).traitMatch.opponentGameContext.all.allowed.average,75);
 const future=games.map(r=>r.date===input.asOf?{...r,points:99}:r);assert.deepEqual(createResearch(future).run(input),q);
 const missing=games.filter(r=>!(r.gameId==='2000'&&r.playerId==='10'));assert.equal(createResearch(missing).run(input).traitMatch.opponentGameContext.all.allowed,null);
 assert.equal(createResearch(rows).run(opts).traitMatch.opponentGameContext.all.allowed,null);
});

test('source team stats remain separate from player sums with paired samples and chronological cutoff',()=>{
 const games=[];const evidence=new Map();
 for(let i=0;i<6;i++){
  const gid=String(3000+i),date='2025-11-'+String(i+1).padStart(2,'0');
  for(let p=1;p<=10;p++){const team=p<=5?'1':'2';games.push({...rows[0],playerId:String(p),playerKey:'ncaab:espn:'+p,gameId:gid,date,team,opponent:team==='1'?'2':'1',venueSide:team==='1'?'home':'away',rebounds:4});}
  evidence.set(gid,{date,status:'RECONCILED',teams:['1','2'].map(team=>({team,checks:{Rebounds:{status:'DIFFERENCE',observed:20,source:i===5?99:team==='1'?25:24}}}))});
 }
 const input={playerKey:'ncaab:espn:1',line:4.5,asOf:'2025-11-06',opponent:'2',stat:'Rebounds'};
 const q=createResearch(games,{teamEvidence:evidence}).run(input),x=q.traitMatch.opponentGameContext;
 assert.equal(x.all.allowed.average,20);assert.equal(x.sourceTeamContext.all.allowed.average,25);assert.equal(x.sourceTeamContext.all.produced.average,24);assert.equal(x.sourceTeamContext.all.allowedDifferences,5);assert.equal(x.sourceTeamContext.automaticAdjustment,null);
 assert.equal(createResearch(games).run(input).traitMatch.opponentGameContext.sourceTeamContext.all.allowed,null);
 evidence.delete('3000');assert.equal(createResearch(games,{teamEvidence:evidence}).run(input).traitMatch.opponentGameContext.sourceTeamContext.all.allowed,null);
});

test('calendar splits use Eastern scheduled start and verified neutral sites, and withhold sparse or unknown evidence',()=>{
 const data=rows.map(r=>({...r,start:r.date+(r.date<'2025-11-06'?'T20:00:00.000Z':'T23:00:00.000Z'),neutralSite:r.date<'2025-11-06'?true:false}));
 const cal=createResearch(data).run(opts).traitMatch.calendar;
 assert.equal(cal.dayNight.knownGames,10);assert.equal(cal.dayNight.daytime.games,5);assert.equal(cal.dayNight.evening.games,5);
 assert.equal(cal.verifiedVenue.neutral.games,5);assert.equal(cal.verifiedVenue.neutral.average,12);assert.equal(cal.verifiedVenue.home.average,null);
 assert.equal(Object.values(cal.byDay).reduce((s,x)=>s+x.games,0),10);assert.equal(createResearch(rows).run(opts).traitMatch.calendar.dayNight.knownGames,0);
 assert.equal(createResearch(rows).run(opts).traitMatch.calendar.verifiedVenue.unknownGames,10);
 const changed=data.map(r=>r.date===opts.asOf?{...r,start:'2025-11-11T12:00:00.000Z',neutralSite:true}:r);assert.deepEqual(createResearch(changed).run(opts).traitMatch.calendar,cal);
});

test('historical game scripts classify margins and overtime without affecting projection or future cutoff',()=>{
 const data=rows.map(r=>({...r,gamePeriods:r.date<'2025-11-06'?2:3,finalMargin:r.date<'2025-11-06'?3:-18}));
 const q=createResearch(data).run(opts),s=q.scenarios.historicalGameScript;
 assert.equal(s.knownPeriodGames,10);assert.equal(s.knownMarginGames,10);assert.equal(s.margin.close.average,12);assert.equal(s.margin.largeLoss.games,5);assert.equal(s.margin.largeWin.average,null);assert.equal(s.overtime.regulation.games,5);assert.equal(s.overtime.overtime.average,12);assert.equal(s.automaticAdjustment,null);assert.equal(q.projection_enabled,false);
 const changed=data.map(r=>r.date===opts.asOf?{...r,finalMargin:40,gamePeriods:2}:r);assert.deepEqual(createResearch(changed).run(opts).scenarios,q.scenarios);
 const unknown=createResearch(rows).run(opts).scenarios.historicalGameScript;assert.equal(unknown.knownMarginGames,0);assert.equal(unknown.margin.close.average,null);
});
