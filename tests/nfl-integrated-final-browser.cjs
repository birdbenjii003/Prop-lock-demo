'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const url=process.env.PROP_LOCK_URL||'http://127.0.0.1:8765/';
async function main(){
 const browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 fs.mkdirSync('test-results',{recursive:true});
 try{
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>nflSource==='hosted'&&importedProps.length>0,null,{timeout:90000});
  const players=await page.evaluate(()=>{
   const out=[];
   for(const g of playerGroups()){
    const p=g.props[0];if(!scenarioAutoKey(p)||scenarioStudy(p,importedProps,lineFor(p)).scenarios.length===0)continue;
    if(out.some(x=>x.team===p.team))continue;
    out.push({key:g.key,name:g.name,team:p.team,position:p.position,gsis:scenarioGsisId(p)});
    if(out.length===3)break;
   }
   return out;
  });
  assert.equal(players.length,3);
  const now=Date.now(),date=new Date(now+86400000).toISOString();
  const csv=['gsis_id,espn_id,display_name,position',...players.map((p,i)=>[p.gsis,100+i,'"'+p.name.replaceAll('"','""')+'"',p.position].join(','))].join('\n');
  const fulfill=(r,data)=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
  await page.route('**/players/players.csv',r=>r.fulfill({status:200,contentType:'text/plain',headers:{'access-control-allow-origin':'*'},body:csv}));
  await page.route('**/teams/*/roster',r=>{
   const team=r.request().url().split('/').at(-2).toUpperCase(),i=players.findIndex(p=>p.team===team);
   if(i===2)return r.fulfill({status:503,body:'unavailable',headers:{'access-control-allow-origin':'*'}});
   return fulfill(r,{athletes:i<0?[]:[{items:[{id:String(100+i),fullName:players[i].name,position:{abbreviation:players[i].position}}]}]});
  });
  await page.route('**/scoreboard?*',r=>fulfill(r,{events:players.map((p,i)=>({id:String(i+1),competitions:[{date,status:{type:{state:'pre'}},competitors:[{team:{abbreviation:p.team},homeAway:'home'},{team:{abbreviation:p.team==='GB'?'CHI':'GB'},homeAway:'away'}],venue:{fullName:'Lambeau Field',indoor:false}}]}))}));
  await page.route('**/api.open-meteo.com/**',r=>fulfill(r,{hourly:{time:[Date.parse(date)/1000],temperature_2m:[42],wind_speed_10m:[8]}}));
  await page.route('**/data/live/nfl_injuries.json',r=>fulfill(r,{schemaVersion:1,sport:'NFL',type:'injuries',source:'ESPN',fetchedAt:new Date(now).toISOString(),teamsReported:players.map(p=>p.team),count:3,injuries:players.map((p,i)=>({espnId:String(100+i),team:p.team,displayName:p.name,designation:i===0?'Questionable':'Out',rosterEvidence:'ROSTER_MATCH',espnIdEvidence:'ATHLETE_PROFILE_LINK'}))}));
  async function select(p){
   await page.locator('#search').fill(p.name);
   await page.locator('[data-profile="'+encodeURIComponent(p.key)+'"]').click();
  }
  const report=page.locator('#scenarioUnifiedReport');
  await select(players[0]);
  await report.getByText(/Player designation: Questionable/).waitFor({timeout:30000});
  assert.match(await report.innerText(),/Kickoff forecast: 42°F, 8 mph/);
  assert.match(await report.innerText(),/not probabilities/);
  const trait=page.locator('#traitMatchPanel'),status=page.locator('#traitOpponentStatus');
  const expectedOpponent=p=>p.team==='GB'?'CHI':'GB';
  await status.getByText('Upcoming opponent from corroborated third-party schedule: '+expectedOpponent(players[0]),{exact:true}).waitFor();
  assert.equal(await page.locator('#opponentSelect').inputValue(),expectedOpponent(players[0]));
  assert.match(await trait.innerText(),/Unified Trait Match report/);
  const combined=page.locator('#combinedResearchContext'), evidence=page.locator('#combinedEvidenceReport');
  async function checkCombined(){
   const expected=await page.evaluate(()=>{
    const p=propsForView().find(x=>x.id===selectedId&&x.sport===currentSport);
    const r=currentCombinedContext(p,lineFor(p)),s=combinedResearchReport(r);
    return {line:r.line,stat:r.stat,team:r.choice.team,mode:r.choice.mode,aligned:r.contextAligned,status:s.status,html:combinedContextHtml(r,escapeHtml),projection:r.projection_enabled};
   });
   assert.equal(expected.projection,false);
   assert.equal(await combined.innerHTML(),await page.evaluate(html=>{const d=document.createElement('div');d.innerHTML=html;return d.innerHTML;},expected.html));
   assert.ok((await combined.innerText()).includes(expected.stat+' · '+expected.line.toFixed(1)));
   assert.ok((await combined.innerText()).includes('Comparison defense: '+expected.team+' · '+expected.mode.replaceAll('_',' ')));
   assert.match(await evidence.innerText(),/Observed historical range/);
   assert.match(await evidence.innerText(),/Conditional performance range/);
   assert.match(await evidence.innerText(),/not independent votes/);
   assert.match(await evidence.innerText(),/No combined probability/);
   return expected;
  }
  assert.equal((await checkCombined()).aligned,true);
  const baseline=await page.locator('.dd3-content').innerText();
  const scenarioBefore=await report.innerText();
  const alternatives=await page.locator('#opponentSelect option').evaluateAll(els=>els.map(e=>e.value));
  const manual=alternatives.find(t=>t!==expectedOpponent(players[0]));
  assert.ok(manual);
  await page.locator('#opponentSelect').selectOption(manual);
  assert.match(await status.innerText(),/Manual comparison:/);
  assert.equal(await page.locator('#opponentSelect').inputValue(),manual);
  assert.equal(await page.locator('.dd3-content').innerText(),baseline);
  assert.equal(await report.innerText(),scenarioBefore);
  const manualContext=await checkCombined();assert.equal(manualContext.team,manual);assert.equal(manualContext.aligned,false);
  assert.doesNotMatch(await evidence.innerText(),/Trait Match · Comparable-player opponent allowance/);
  await page.locator('#traitAutoOpponent').click();
  assert.equal(await page.locator('#opponentSelect').inputValue(),expectedOpponent(players[0]));
  assert.equal((await checkCombined()).aligned,true);
  await page.locator('#lineNumber').fill('999');
  await page.locator('#lineNumber').press('Tab');
  await page.waitForFunction(()=>document.querySelector('#scenarioUnifiedReport')?.textContent.includes('Below line under assumptions:'));
  assert.match(await report.innerText(),/Above line under assumptions: None in modeled assumptions/);
  assert.notEqual(await page.locator('.dd3-content').innerText(),baseline);
  assert.match(await trait.innerText(),/Selected research line: 999\.0/);
  const expectedCounts=await page.evaluate(()=>{
   const p=propsForView().find(x=>x.id===selectedId&&x.sport===currentSport);
   const d=document.querySelector('#opponentSelect').value;
   return traitMatchEvidence(p,importedProps,d,lineFor(p)).player;
  });
  assert.ok(expectedCounts&&expectedCounts.n>0);
  assert.match(await trait.innerText(),new RegExp(expectedCounts.above+' above / '+expectedCounts.below+' below / '+expectedCounts.equal+' equal'));
  assert.equal((await checkCombined()).line,999);
  await select(players[1]);
  await report.getByText(/Player designation: Out/).waitFor({timeout:30000});
  assert.doesNotMatch(await report.innerText(),/Player designation: Questionable/);
  await status.getByText('Upcoming opponent from corroborated third-party schedule: '+expectedOpponent(players[1]),{exact:true}).waitFor();
  assert.equal(await page.locator('#opponentSelect').inputValue(),expectedOpponent(players[1]));
  assert.equal((await checkCombined()).aligned,true);
  await select(players[2]);
  await report.getByText(/External context unavailable/).waitFor({timeout:30000});
  assert.doesNotMatch(await report.innerText(),/Player designation: Out/);
  assert.match(await report.innerText(),/Conditional evidence/);
  assert.match(await status.innerText(),/Historical comparison only:/);
  assert.match(await trait.innerText(),/Unified Trait Match report/);
  assert.doesNotMatch(await status.innerText(),/Upcoming opponent from corroborated/);
  const fallback=await checkCombined();assert.equal(fallback.mode,'HISTORICAL_ONLY');assert.equal(fallback.aligned,false);
  assert.match(await evidence.innerText(),/Upcoming game context unavailable or unverified/);
  assert.doesNotMatch(await evidence.innerText(),/Trait Match · Comparable-player opponent allowance/);
  assert.deepEqual(errors,[]);
  await combined.scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/nfl-integrated-final-mobile.png'});
  console.log('PASS: integrated NFL three-method report, automatic/manual opponent, line changes, player switching, missing context and preserved individual research');
 }catch(e){await page.screenshot({path:'test-results/nfl-integrated-final-failure.png'}).catch(()=>{});throw e;}
 finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
