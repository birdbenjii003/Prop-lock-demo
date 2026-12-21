'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {openRetainedBrain}=require('../scripts/prop-lock-retained-brain.cjs');
const rows=Array.from({length:10},(_,i)=>({playerId:'123',name:'Example Player',gameId:String(i+1),date:'2025-11-'+String(i+1).padStart(2,'0'),team:'ATL',opponent:'BOS',completed:true,minutes:30,points:20,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}));
const nba={data:{rows},source:'NBA_FIXTURE'};
const nfl={data:{profiles:[{source:'imported',sport:'NFL',name:'Example NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))}]},cut:{nflThrough:{season:2025,week:10}},source:'NFL_FIXTURE'};
test('retained session opens one historical scope and keeps cut immutable',async()=>{
 const session=await openRetainedBrain({sports:['NBA','NFL','NHL'],asOf:'2025-11-11',nflThrough:{season:2025,week:10}},{loader:async sport=>sport==='NBA'?nba:sport==='NFL'?nfl:{reason:'MISSING_FIXTURE'}});
 assert.equal(session.status,'HISTORICAL_SESSION_OPEN');assert.equal(session.coverage[2].status,'SOURCE_UNAVAILABLE');assert.equal(session.coverage[0].daysFromCutoff,1);
 const q=session.search({query:'Example',limit:100});assert.equal(q.totalMatches,2);
 const request={sport:'NBA',playerKey:'nba:123',stat:'Points',line:19.5,opponent:'BOS'};
 const report=session.research(request);assert.notEqual(report.status,'UNAVAILABLE');assert.equal(report.projection_enabled,false);assert.equal(report.decision.decision,'WITHHELD');assert.equal(report.decision.gates.find(g=>g.id==='HISTORY').status,'OBSERVED');assert.equal(report.decision.usageComparison.unit,'minutes');
 const football=session.research({sport:'NFL',playerKey:'id:00-0000001',stat:'Rushing Yards',line:50.5,opponent:'DET'});assert.notEqual(football.status,'UNAVAILABLE');assert.equal(football.decision.decision,'WITHHELD');
 assert.deepEqual(session.method({...request,method:'deepDive'}).detail,report.details.deepDive);
 assert.equal(session.scan({candidates:[{id:'fixture',...request}]}).researches.length,1);
 assert.equal(session.research({...request,asOf:'2025-11-12'}).reason,'SESSION_CUTOFF_IMMUTABLE');
});
test('separate sources never blend and future-only scope is not loaded',async()=>{
 const later={data:{rows:rows.map(r=>({...r,date:'2025-12-01'}))},source:'LATER'};
 const x=await openRetainedBrain({sports:['NBA'],asOf:'2025-11-11'},{loader:async()=>[nba,later]});assert.equal(x.coverage[0].source,'NBA_FIXTURE');
 const y=await openRetainedBrain({sports:['NBA'],asOf:'2025-11-11'},{loader:async()=>[nba,{...nba,source:'DUPLICATE'}]});assert.equal(y.status,'NO_RETAINED_SOURCES');assert.equal(y.coverage[0].reason,'AMBIGUOUS_RETAINED_SCOPE');
});
test('NFL archive cannot silently align weekly history to explicit date or later cutoff',async()=>{
 for(const args of [{asOf:'2025-11-11'},{asOf:'2025-11-11',nflThrough:{season:2025,week:11}}]){
 const x=await openRetainedBrain({sports:['NFL'],...args},{loader:async()=>nfl});assert.equal(x.status,'NO_RETAINED_SOURCES');}
});

test('decision inventory separates historical disagreement, scenario sensitivity, source gaps and availability gates across sport scopes',()=>{
 const {reviewReport}=require('../scripts/prop-lock-brain.cjs');
 const {assessDecision}=require('../scripts/prop-lock-brain-quality.cjs');
 const ref=(method,label,value,kind='HISTORICAL')=>({method,label,value,kind,relation:value>10?'ABOVE':value<10?'BELOW':'EQUAL'});
 const deep=[ref('Deep Dive','Recent',12),ref('Deep Dive','Full',14)];
 const scenario=[ref('Scenarios','Hypothetical low',8,'CONDITIONAL'),ref('Scenarios','Hypothetical high',15,'CONDITIONAL')];
 const trait=[ref('Trait Match','Peers',9)];
 const make=(sport,dd,sc,tm,extra={})=>({sport,line:10,opponent:'OPP',status:'DESCRIPTIVE_EVIDENCE',sourceStatus:'DESCRIPTIVE_EVIDENCE',methods:{deepDive:{sourceStatus:'OBSERVED',references:dd},scenarios:{sourceStatus:'CONDITIONAL',references:sc},traitMatch:{sourceStatus:'OBSERVED',references:tm}},historicalReferences:[...dd,...sc,...tm].filter(r=>r.kind==='HISTORICAL'),conditionalReferences:[...dd,...sc,...tm].filter(r=>r.kind==='CONDITIONAL'),ranges:[],missing:[],flags:[],...extra});
 const quality={history:{all:{games:10},recent:{games:5}},usage:{unit:'minutes',recentAverage:30,previousAverage:25},matchup:{historicalHeadToHead:{games:5}},peers:{distinctGames:5,distinctPlayers:3},freshness:{status:'OBSERVED_DATE'},roleBoundary:false,issues:['MARKET_LINE_NOT_VERIFIED','LIVE_CONTEXT_NOT_VERIFIED','INDEPENDENT_CALIBRATION_UNAVAILABLE']};
 const assess=(r,q=quality)=>assessDecision(r,reviewReport(r),q);
 for(const sport of ['NFL','NBA','MLB','NHL','NCAAB','NCAAF']){
  const d=assess(make(sport,deep,scenario,trait));
  assert.equal(d.status,'CONFLICT_OR_SOURCE_REVIEW');assert.equal(d.decision,'WITHHELD');assert.equal(d.independentMethods,false);assert.equal(d.combinedScore,null);assert.equal(d.projection_enabled,false);
  const h=d.conflicts.find(x=>x.kind==='ACROSS_METHOD_HISTORICAL:deepDive:traitMatch');assert.equal(h.examples[0].above.value,14);assert.equal(h.examples[0].below.value,9);
  assert.ok(d.conflicts.some(x=>x.kind==='WITHIN_METHOD_CONDITIONAL:scenarios'));assert.ok(d.conflicts.some(x=>x.kind==='CONDITIONAL_VS_HISTORICAL'));
  assert.equal(d.usageComparison.direction,'INCREASED');assert.equal(d.usageComparison.verifiedUpcomingRole,false);
  const aligned=make(sport,deep,[scenario[1]],[ref('Trait Match','Peers',10)]);
  const ok=assess(aligned);assert.equal(ok.status,'HISTORICAL_REVIEW_READY');assert.equal(ok.decision,'WITHHELD');assert.equal(ok.conflicts.length,0);
  const gap=assess(aligned,{...quality,history:{all:{games:2},recent:{games:2}},peers:{distinctGames:null,distinctPlayers:null}});assert.equal(gap.status,'EVIDENCE_GAPS_REVIEW');assert.ok(gap.gates.some(g=>g.id==='HISTORY'&&g.status==='REVIEW'));assert.ok(gap.gates.some(g=>g.id==='PEERS'&&g.status==='UNKNOWN'));
  const out=assess(make(sport,deep,[],trait,{status:'REPORTED_PLAYER_OUT'}));assert.equal(out.status,'RESEARCH_BLOCKED');
  assert.equal(assess(make(sport,[],scenario,trait)).status,'RESEARCH_BLOCKED');
  const flag=assess({...aligned,flags:['SOURCE_CONFLICT']});assert.equal(flag.status,'CONFLICT_OR_SOURCE_REVIEW');assert.deepEqual(flag.sourceFlags,['SOURCE_CONFLICT']);
  const cross=assess(make(sport,deep,[],[ref('Trait Match','Alternative',8,'CONDITIONAL'),ref('Trait Match','Alternative high',12,'CONDITIONAL')]));assert.ok(cross.conflicts.some(x=>x.kind==='WITHIN_METHOD_CONDITIONAL:traitMatch'));
 }
});
