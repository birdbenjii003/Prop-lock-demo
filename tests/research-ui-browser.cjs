'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {openRetainedBrain}=require('../scripts/prop-lock-retained-brain.cjs');
const {createResearchServer}=require('../scripts/prop-lock-research-server.cjs');
const {createScenarioContextSource}=require('../scripts/prop-lock-game-day-scenarios.cjs');
(async()=>{
 const rows=Array.from({length:10},(_,i)=>({playerId:'123',name:'Test Player',gameId:String(i+1),date:'2025-11-'+String(i+1).padStart(2,'0'),team:'ATL',opponent:'BOS',completed:true,minutes:30,points:20,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}));
 const nfl={data:{profiles:[{source:'imported',sport:'NFL',name:'Test Runner',playerKey:'id:00-0000001',stat:'Rushing Yards',position:'RB',team:'CHI',opp:'DET',records:Array.from({length:10},(_,i)=>({season:2025,week:i+1,team:'CHI',opp:'DET',value:60}))}]},cut:{nflThrough:{season:2025,week:10}},source:'NFL_FIXTURE'};
 const session=await openRetainedBrain({sports:['NBA','NFL','NHL'],asOf:'2025-11-11',nflThrough:{season:2025,week:10}},{loader:async s=>s==='NBA'?{data:{rows},source:'TEST_ONLY_FIXTURE'}:s==='NFL'?nfl:{reason:'TEST_SOURCE_MISSING'}});
 const now=Date.now(),stamp=new Date(now).toISOString(),start=new Date(now+3600000).toISOString();
 const providerFixture={enabled:()=>true,snapshot:async req=>({status:'PROVIDER_SNAPSHOT_UNVERIFIED',capturedAt:stamp,markets:[{sport:req.sport,playerName:'Test Player',providerPlayerId:'TEST_PLAYER_NBA',providerTeamId:'TEST_HOME',providerOpponentId:'TEST_AWAY',stat:'Points',role:null,line:25.5,bookmaker:req.bookmaker,opponentName:'Boston Celtics',observedAt:stamp,startsAt:start,eventId:'E',providerHomeId:'TEST_HOME',providerAwayId:'TEST_AWAY',providerHomeName:'Atlanta Hawks',providerAwayName:'Boston Celtics'}],diagnostics:{remainingWithheld:0}})};
 const gameDaySource={enabled:()=>true,snapshot:async ({sport})=>({status:'SCOREBOARD_OBSERVED',sport,date:'2026-12-29',fetchedAt:stamp,withheld:0,cacheHit:false,events:[{sport,eventId:'789',away:{name:'Boston Celtics',espnTeamId:'2'},home:{name:'Atlanta Hawks',espnTeamId:'1'},state:'SCHEDULED',pregameScheduleObserved:true,startsAt:start,venue:{name:'Arena',espnVenueId:'8',indoor:false},neutralSite:false}]})};
 const contextBase={eventId:'789',startsAt:start,scheduleFetchedAt:stamp,fetchedAt:stamp,expiresAt:new Date(now+600000).toISOString(),requests:0};
 const weatherSource={enabled:()=>true,snapshot:async({sport})=>({...contextBase,sport,status:'KICKOFF_FORECAST_OBSERVED',venue:{espnVenueId:'8'},forecast:{temperatureF:60,windSpeed:'8 mph',windDirection:'N',precipitationProbabilityPct:10},source:'NWS_HOURLY_FORECAST'})};
 const personnelSource={enabled:()=>true,snapshot:async({sport})=>({...contextBase,sport,status:'EVENT_SUMMARY_PERSONNEL_OBSERVED',homeTeamId:'1',awayTeamId:'2',injuries:[{athleteId:'123',teamId:'1',name:'Test Player',designation:'QUESTIONABLE',reportDate:stamp}],lineupObservations:[],issues:{},source:'ESPN_EVENT_SUMMARY'})};
 const scenarioContextSource=createScenarioContextSource({gameDaySource,weatherSource,personnelSource,env:{PROP_LOCK_GAME_DAY_SCENARIOS_ENABLED:'true'},clock:()=>now});
 const server=createResearchServer(session,{clock:()=>now,marketSource:providerFixture,gameDaySource,weatherSource,personnelSource,scenarioContextSource,scheduleSource:{enabled:()=>true,match:async()=>({status:'INDEPENDENT_SCHEDULE_MATCH',source:'ESPN',sport:'NBA',eventId:'789',espnHomeId:'1',espnAwayId:'2',espnHomeCode:'ATL',espnAwayCode:'BOS',startsAt:start,fetchedAt:stamp})},rosterSource:{check:async s=>({...s,rosterFetchedAt:stamp,rosterReview:{status:'ROSTER_COMPARISON_COMPLETE'},markets:s.markets.map(m=>({...m,rosterEvidence:{status:'ROSTER_ID_AND_NAME_CORROBORATED'}}))})}});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
   const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);await page.getByText('2/3 sources').waitFor();
   await page.locator('#game-day-sport').selectOption('NBA');await page.locator('#game-day-run').click();await page.locator('#game-day-events').getByText('Boston Celtics at Atlanta Hawks').waitFor();await page.getByRole('button',{name:'Check kickoff weather'}).click();await page.getByText('60 °F · Wind 8 mph N',{exact:false}).waitFor();await page.getByRole('button',{name:'Check player status reports'}).click();await page.getByText('Test Player · QUESTIONABLE',{exact:false}).first().waitFor();await page.getByRole('button',{name:'Review game-day Scenarios'}).click();await page.getByText('Scenario context · no numerical adjustment').waitFor();await page.getByText('1 fresh reported injury entries',{exact:false}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Schedule overflow');await page.locator('#game-day-sport').selectOption('NHL');assert.equal(await page.locator('#game-day-events').textContent(),'');
   await page.locator('#sport').selectOption('NBA');await page.locator('#query').fill('Test Player');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByRole('button',{name:/Test Player/}).click();
   await page.locator('#stat').selectOption({label:'Points'});await page.locator('#line').fill('19.5');await page.locator('#opponent').fill('BOS');
   for(const method of ['all','deepDive','scenarios','traitMatch']){
    await page.locator('label:has(input[name="method"][value="'+method+'"])').click();
    await page.getByRole('button',{name:'Run research'}).click();
    await page.getByText('Descriptive research, not a calibrated prediction.',{exact:false}).waitFor();
    assert.equal(await page.locator('#results .result-line').textContent(),'19.5');
    if(method==='all'){await page.locator('#results').getByRole('heading',{name:'Brain evidence review'}).waitFor();await page.locator('#results').getByText('Evidence checks and conflicts').click();await page.locator('#results').getByText(/NORMALIZED REFERENCE PRESENT/i).first().waitFor();}
    assert.ok((await page.locator('#results').textContent()).includes('Manual line'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Unexpected horizontal overflow');
   }
   await page.locator('#line').fill('20.5');assert.equal(await page.locator('#results').isVisible(),false,'Stale research not cleared');
   await page.getByRole('button',{name:'Add to batch'}).click();await page.getByText('1/20',{exact:true}).waitFor();
   await page.getByRole('button',{name:'Add to batch'}).click();await page.getByText('This exact prop is already in your batch.').waitFor();
   await page.locator('#sport').selectOption('NFL');await page.locator('#query').fill('Test Runner');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByRole('button',{name:/Test Runner/}).click();
   await page.locator('#stat').selectOption({label:'Rushing Yards'});await page.locator('#line').fill('50.5');await page.locator('#opponent').fill('DET');
   await page.getByRole('button',{name:'Add to batch'}).click();await page.getByText('2/20',{exact:true}).waitFor();
   await page.locator('#batch-run').click();await page.getByText('2 of 2 researched', {exact:false}).waitFor();
   await page.getByRole('button',{name:'View full research for Test Player Points 20.5'}).click();
   await page.locator('#batch-detail').getByRole('heading',{name:'Test Player · Full research'}).waitFor();
   assert.equal(await page.locator('#batch-detail .result-line').textContent(),'20.5');
   await page.getByRole('button',{name:'View full research for Test Runner Rushing Yards 50.5'}).click();
   assert.equal(await page.locator('#batch-detail .result-line').textContent(),'50.5');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Batch overflow');
   await page.getByRole('button',{name:'Remove Test Runner Rushing Yards 50.5'}).click();
   assert.equal(await page.locator('#batch-results').isVisible(),false,'Old results not cleared');
   await page.locator('#batch-clear').click();await page.getByText('0/20',{exact:true}).waitFor();assert.equal(await page.locator('#batch-run').isDisabled(),true);
   await page.locator('#market-source').fill('TEST_ONLY');
   await page.locator('#market-csv').fill('sport,player,stat,line,role,opponent\nNBA,Test Player,Points,22.5,,BOS\nNFL,Test Runner,Rushing Yards,50.5,,DET\nNBA,Unknown Player,Points,9.5,,');
   await page.getByRole('button',{name:'Research imported lines'}).click();
   await page.getByText('2 of 3 researched · 1 withheld', {exact:false}).waitFor();
   await page.getByRole('button',{name:'View imported research for Test Player Points 22.5'}).click();
   await page.locator('#market-detail').getByText('Imported unverified line', {exact:false}).waitFor();
   assert.equal(await page.locator('#market-detail .result-line').textContent(),'22.5');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Market import overflow');
   await page.locator('#market-source').fill('Changed source');assert.equal(await page.locator('#market-results').isVisible(),false);
   console.log('RESEARCH_UI_MARKET_IMPORT_PASS',JSON.stringify(viewport));
   await page.locator('#market-csv').fill('');
   await page.locator('#provider-sport').selectOption('NBA');
   await page.getByRole('button',{name:'Fetch snapshot'}).click();
   await page.getByText('1 paired lines', {exact:false}).waitFor();
   await page.getByText('Historical name/stat candidate: nba:123', {exact:false}).waitFor();
   await page.getByRole('button',{name:'Prepare supplied lines for research'}).click();
   assert.match(await page.locator('#market-csv').inputValue(),/"NBA","Test Player","Points","25.5","",""/);
   assert.equal(await page.locator('#market-source').inputValue(),'SportsGameOdds / draftkings');
   await page.getByRole('button',{name:'Research imported lines'}).click();
   await page.getByText('1 of 1 researched', {exact:false}).waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Provider snapshot overflow');
   await page.getByRole('button',{name:'Research corroborated lines'}).click();
   await page.locator('#provider-reports').getByText('1 of 1 researched',{exact:false}).waitFor();
   await page.getByRole('button',{name:'View snapshot research'}).click();
   await page.locator('#provider-detail').getByText('Provider-reported unverified line',{exact:false}).waitFor();await page.locator('#provider-detail').getByText('Scenarios · live game-day evidence').waitFor();await page.locator('#provider-detail').getByText('Reported player status: QUESTIONABLE').waitFor();
   assert.equal(await page.locator('#provider-detail .result-line').textContent(),'25.5');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Provider research overflow');
   await page.locator('#provider-book').selectOption('fanduel');
   assert.equal(await page.locator('#provider-detail').isVisible(),false);
   console.log('RESEARCH_UI_PROVIDER_SNAPSHOT_PASS',JSON.stringify(viewport));
   assert.deepEqual(errors,[]);
   console.log('RESEARCH_UI_BATCH_PASS',JSON.stringify(viewport));
   if(process.env.UI_SCREENSHOT&&viewport.width===390){await page.locator('label:has(input[name="method"][value="all"])').click();await page.getByRole('button',{name:'Run research'}).click();await page.getByText('Descriptive research, not a calibrated prediction.',{exact:false}).waitFor();await page.screenshot({path:process.env.UI_SCREENSHOT,fullPage:true});}
   console.log('RESEARCH_UI_BROWSER_PASS',JSON.stringify(viewport));await page.close();
  }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
