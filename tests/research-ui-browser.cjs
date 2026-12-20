'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {openRetainedBrain}=require('../scripts/prop-lock-retained-brain.cjs');
const {createResearchServer}=require('../scripts/prop-lock-research-server.cjs');
(async()=>{
 const rows=Array.from({length:10},(_,i)=>({playerId:'123',name:'Test Player',gameId:String(i+1),date:'2025-11-'+String(i+1).padStart(2,'0'),team:'ATL',opponent:'BOS',completed:true,minutes:30,points:20,rebounds:3,assists:2,threes:2,steals:1,blocks:0,turnovers:1}));
 const session=await openRetainedBrain({sports:['NBA','NHL'],asOf:'2025-11-11'},{loader:async s=>s==='NBA'?{data:{rows},source:'TEST_ONLY_FIXTURE'}:{reason:'TEST_SOURCE_MISSING'}});
 const server=createResearchServer(session);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;try{
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
  for(const viewport of [{width:390,height:844},{width:1280,height:900}]){
   const page=await browser.newPage({viewport});const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);await page.getByText('1/2 sources').waitFor();
   await page.locator('#sport').selectOption('NBA');await page.locator('#query').fill('Test Player');await page.getByRole('button',{name:'Search',exact:true}).click();await page.getByRole('button',{name:/Test Player/}).click();
   await page.locator('#stat').selectOption({label:'Points'});await page.locator('#line').fill('19.5');await page.locator('#opponent').fill('BOS');
   for(const method of ['all','deepDive','scenarios','traitMatch']){
    await page.locator('label:has(input[name="method"][value="'+method+'"])').click();
    await page.getByRole('button',{name:'Run research'}).click();
    await page.getByText('Descriptive research, not a calibrated prediction.',{exact:false}).waitFor();
    assert.equal(await page.locator('#results .result-line').textContent(),'19.5');
    assert.ok((await page.locator('#results').textContent()).includes('Manual line'));
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,'Unexpected horizontal overflow');
   }
   await page.locator('#line').fill('20.5');assert.equal(await page.locator('#results').isVisible(),false,'Stale research not cleared');
   assert.deepEqual(errors,[]);
   if(process.env.UI_SCREENSHOT&&viewport.width===390){await page.locator('label:has(input[name="method"][value="all"])').click();await page.getByRole('button',{name:'Run research'}).click();await page.getByText('Descriptive research, not a calibrated prediction.',{exact:false}).waitFor();await page.screenshot({path:process.env.UI_SCREENSHOT,fullPage:true});}
   console.log('RESEARCH_UI_BROWSER_PASS',JSON.stringify(viewport));await page.close();
  }
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
