'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {researchPublishedNflMarkets,researchArchivedNflQuotes,gradeCompletedNflResearch}=require('../scripts/prop-lock-brain.cjs');
const codes='ARI ATL BAL BUF CAR CHI CIN CLE DAL DEN DET GB HOU IND JAX KC LAC LAR LV MIA MIN NE NO NYG NYJ PHI PIT SEA SF TB TEN WSH'.split(' ');
const now='2027-01-02T13:00:00Z',observedAt='2027-01-02T12:55:00Z';
const player=t=>'00-'+String(codes.indexOf(t)+1).padStart(7,'0');
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'prop-lock-auto-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const live=path.join(root,'data','live');fs.mkdirSync(live,{recursive:true});fs.copyFileSync(path.join(__dirname,'..','index.html'),path.join(root,'index.html'));
 let ring=[...codes],id=1000;const games=[];
 for(let r=0;r<17;r++){
  for(let i=0;i<16;i++){
   const week=r<16?r+1:17+Math.floor(i/8);
   games.push({id:String(++id),week,home:ring[i],away:ring[31-i],kickoff:new Date(Date.UTC(2026,8,6+7*(week-1),17)).toISOString()});
  }
  ring=[ring[0],ring[31],...ring.slice(1,31)];
 }
 const calendar={schemaVersion:1,source:'nflverse/nfldata',verification:'unverified',season:2026,fetchedAt:'2027-01-02T12:00:00Z',games};
 const snapshot=(week,state,fetchedAt,scope)=>({schemaVersion:1,sport:'NFL',type:'schedule',source:'ESPN',verification:'unverified',scope,fetchedAt,count:games.filter(g=>g.week===week).length,events:games.filter(g=>g.week===week).map(g=>({id:g.id,kickoff:g.kickoff,teams:[{abbreviation:g.home,homeAway:'home'},{abbreviation:g.away,homeAway:'away'}],state,completed:state==='post',statusName:state==='post'?'STATUS_FINAL':'STATUS_SCHEDULED'}))});
 const schedule=snapshot(18,'pre','2027-01-02T12:00:00Z','provider_default_scoreboard'),prior=snapshot(17,'post','2027-01-01T12:00:00Z','provider_explicit_week_scoreboard');
 const archive={schemaVersion:1,weeks:{'2026-17':prior}};
 const write=(name,obj)=>fs.writeFileSync(path.join(live,name),JSON.stringify(obj));
 write('nfl_schedule.json',schedule);write('nfl_week_calendar.json',calendar);write('nfl_completed_weeks.json',archive);
 const header='player_display_name,player_id,recent_team,opponent_team,season,week,season_type,attempts,passing_yards,rushing_yards,receiving_yards,receptions,targets,passing_tds,rushing_tds,receiving_tds,passing_interceptions,carries';
 const row=(team,opp,season,week,value)=>['Player '+team,player(team),team,opp,season,week,'REG',0,0,value,0,0,0,0,0,0,0,12].join(',');
 const hist=[header],current=[header];
 for(const g of games.filter(g=>g.week>=10)){for(const [a,b] of [[g.home,g.away],[g.away,g.home]])current.push(row(a,b,2026,g.week,g.week===18?999:60));}
 hist.push(row('CHI','DET',2025,1,35));
 fs.writeFileSync(path.join(root,'data','nfl_history_2023_2025.csv'),hist.join('\n'));
 fs.writeFileSync(path.join(root,'data','nfl_2026.csv'),current.join('\n'));
 const target=games.find(g=>g.week===18),market={id:'valid',eventId:target.id,playerKey:'id:'+player(target.home),stat:'Rushing Yards',line:50.5,team:target.home,observedAt,source:'fixture-market'};
 return {root,live,calendar,schedule,archive,market,write,current};
}
test('automatic route resolves cutoff and opponent, runs all three methods without future raw history',t=>{
 const f=fixture(t);
 const r=researchPublishedNflMarkets({snapshotAt:now,markets:[f.market]},{rootDir:f.root});
 assert.equal(r.status,'NFL_RESEARCH_PREPARED_UNVERIFIED');assert.deepEqual(r.nflThrough,{season:2026,week:17});
 assert.equal(r.scheduleAlignment.byeTeams,16);assert.equal(r.history.excludedFutureRows,16);
 assert.equal(r.history.cutoffTeams,16);assert.equal(r.marketLineVerified,false);assert.equal(r.currentRosterVerified,false);assert.equal(r.projection_enabled,false);
 const row=r.rows[0],result=r.researches[row.researchIndex].result;
 assert.notEqual(row.researchStatus,'UNAVAILABLE');assert.equal(result.report.playerKey,f.market.playerKey);
 assert.equal(result.report.opponent,row.market.opponent);assert.ok(result.report.historicalReferences.length);
 assert.ok(result.report.historicalReferences.every(x=>x.value<999));assert.deepEqual(Object.keys(result.report.methods),['deepDive','scenarios','traitMatch']);
});
test('missing/stale evidence and missing completion archive never fall back',t=>{
 const f=fixture(t);
 const run=()=>researchPublishedNflMarkets({snapshotAt:now,markets:[f.market]},{rootDir:f.root});
 f.write('nfl_completed_weeks.json',{schemaVersion:1,weeks:{}});assert.equal(run().reason,'NFL_PREVIOUS_WEEK_NOT_RETAINED');
 f.write('nfl_completed_weeks.json',f.archive);f.write('nfl_schedule.json',{...f.schedule,fetchedAt:'2027-01-02T01:00:00Z'});assert.equal(run().reason,'NFL_SCHEDULE_STALE');
 fs.unlinkSync(path.join(f.live,'nfl_week_calendar.json'));assert.equal(run().reason,'NFL_RETAINED_EVIDENCE_UNAVAILABLE');
});
test('invalid line identity, stale market, wrong event and team are isolated',t=>{
 const f=fixture(t),m=f.market;
 const r=researchPublishedNflMarkets({snapshotAt:now,markets:[m,{...m,id:'wrong',team:'ZZ'},{...m,id:'unknown',playerKey:'id:00-9999999'},{...m,id:'stale',observedAt:'2027-01-02T10:00:00Z'},{...m,id:'event',eventId:'99999'},{...m,id:'line',line:-1}]},{rootDir:f.root});
 assert.equal(r.status,'NFL_RESEARCH_PREPARED_UNVERIFIED');assert.deepEqual(r.rows.slice(1).map(x=>x.reason),['NFL_MARKET_TEAM_MISMATCH','NFL_HISTORICAL_PLAYER_TEAM_NOT_ALIGNED','NFL_MARKET_TIMESTAMP_INVALID_OR_STALE','NFL_PREGAME_EVENT_UNAVAILABLE','INVALID_NFL_MARKET']);
 assert.equal(r.researches.length,1);
});
test('incomplete current-week historical team coverage is not silently treated as updated data',t=>{
 const f=fixture(t);fs.writeFileSync(path.join(f.root,'data','nfl_2026.csv'),f.current.filter(line=>!line.includes(',2026,17,')).join('\n'));
 const r=researchPublishedNflMarkets({snapshotAt:now,markets:[f.market]},{rootDir:f.root});
 assert.equal(r.reason,'NFL_RETAINED_HISTORY_UNAVAILABLE');assert.equal(r.historyReason,'NFL_HISTORY_CUTOFF_COVERAGE_INSUFFICIENT');assert.equal(r.researches.length,0);
});

test('automatic Scenarios respects source-corroborated reported absence without changing historical methods',t=>{
 const f=fixture(t),m=f.market,team=m.team,at='2027-01-02T12:00:00Z',name='Player '+team;
 const write=(designation)=>f.write('nfl_injuries.json',{schemaVersion:1,sport:'NFL',type:'injuries',source:'ESPN',verification:'unverified',scope:'league_injury_pilot',fetchedAt:at,teamsReported:[team],count:1,injuries:[{espnId:'11',espnIdEvidence:'ATHLETE_PROFILE_LINK',team,displayName:name,designation}]});
 f.write('nfl_player_crosswalk.json',{schemaVersion:1,source:'nflverse/players',verification:'unverified',fetchedAt:at,count:1,entries:[{gsisId:m.playerKey.slice(3),espnId:'11',name,position:'RB'}]});
 for(const [i,code] of codes.entries())f.write(code==='ATL'?'nfl_roster_pilot_ATL.json':'nfl_roster_'+code+'.json',{schemaVersion:1,sport:'NFL',type:'roster',source:'ESPN',verification:'unverified',scope:'controlled_batch',team:code,fetchedAt:at,count:1,athletes:[{espnId:code===team?'11':String(100+i),displayName:code===team?name:'Other '+code,position:'RB'}]});
 const run=()=>researchPublishedNflMarkets({snapshotAt:now,markets:[m]},{rootDir:f.root});
 write('Out');const held=run();assert.equal(held.rows[0].reason,'NFL_REPORTED_UNAVAILABLE_REVIEW');assert.equal(held.rows[0].scenarioAvailability.scenarioGate,'HOLD_REPORTED_UNAVAILABLE');assert.equal(held.researches.length,0);
 write('Questionable');const reviewed=run();assert.equal(reviewed.status,'NFL_RESEARCH_PREPARED_UNVERIFIED');assert.equal(reviewed.rows[0].scenarioAvailability.scenarioGate,'REPORTED_UNCERTAIN_REVIEW_ONLY');assert.equal(reviewed.rows[0].scenarioAvailability.automaticAdjustment,null);assert.equal(reviewed.currentRosterVerified,false);assert.equal(reviewed.projection_enabled,false);
});

test('paired archive route runs actual historical methods through automatic NFL evidence',t=>{
 const f=fixture(t),m=f.market,event=f.schedule.events.find(e=>e.id===m.eventId);
 const q={provider:'SportsGameOdds',pregame:true,event_id:'provider-event',player_id:'provider-player',stat:'rushing_yards',side:'over',line:m.line,bookmaker:'draftkings',price:'-110',game_start_utc:event.kickoff,captured_at_utc:observedAt,provider_updated_at_utc:observedAt};
 const input={snapshotAt:now,quotes:[q,{...q,side:'under'}],eventMappings:[{providerEventId:q.event_id,eventId:event.id,home:event.teams.find(t=>t.homeAway==='home').abbreviation,away:event.teams.find(t=>t.homeAway==='away').abbreviation}],playerMappings:[{providerPlayerId:q.player_id,playerKey:m.playerKey,team:m.team}]};
 const result=researchArchivedNflQuotes(input,{rootDir:f.root});
 assert.equal(result.bridge.status,'ARCHIVE_PAIRED_UNVERIFIED');
 assert.equal(result.research.status,'NFL_RESEARCH_PREPARED_UNVERIFIED');
 assert.deepEqual(Object.keys(result.research.researches[0].result.report.methods),['deepDive','scenarios','traitMatch']);
 assert.equal(result.marketLineVerified,false);assert.equal(result.projection_enabled,false);
 assert.equal(researchArchivedNflQuotes({...input,playerMappings:[]},{rootDir:f.root}).research,null);
});

test('completed result comparisons require exact final schedule, usage and pregame threshold',t=>{
 const f=fixture(t),g=f.calendar.games.find(x=>x.week===17);
 const m={id:'outcome',eventId:g.id,playerKey:'id:'+player(g.home),stat:'Rushing Yards',line:60,team:g.home,observedAt:new Date(Date.parse(g.kickoff)-600000).toISOString(),source:'TEST_ONLY_SYNTHETIC_THRESHOLD'};
 const run=(markets)=>gradeCompletedNflResearch({snapshotAt:now,markets},{rootDir:f.root});
 const r=run([m,{...m,id:'above',line:59.5},{...m,id:'below',line:60.5},{...m,id:'future',eventId:f.market.eventId},{...m,id:'after',observedAt:g.kickoff},{...m,id:'other',team:'ZZ'}]);
 assert.equal(r.status,'OUTCOMES_COMPARED_UNVERIFIED');
 assert.deepEqual(r.rows.slice(0,3).map(r=>r.outcome),['EQUAL','ABOVE','BELOW']);
 assert.deepEqual(r.rows.slice(3).map(r=>r.reason),['COMPLETED_EVENT_NOT_RETAINED','PREGAME_LINE_TIMESTAMP_REQUIRED','OUTCOME_TEAM_CONFLICT']);
 assert.ok(r.rows.every(r=>!r.settlementVerified&&!r.calibrationVerified));
 f.write('nfl_completed_weeks.json',{schemaVersion:1,weeks:{}});
 assert.equal(run([m]).status,'NO_OUTCOME_EVIDENCE');
});
