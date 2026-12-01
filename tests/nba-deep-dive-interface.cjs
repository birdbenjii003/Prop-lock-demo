'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.resolve('nba.html')).href);
 const rows=Array.from({length:10},(_,i)=>({playerId:'123',gameId:String(i+1),name:'Fixture Player',team:'ATL',opponent:i%2?'BOS':'NYK',date:'2025-11-'+String(i+1).padStart(2,'0'),completed:true,minutes:30,points:i*2,rebounds:5,assists:4,threes:0,steals:1,blocks:0,turnovers:1}));
 const upload=async rows=>page.locator('#nbaFile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(rows))});
 await upload(rows);
 await page.locator('#nbaControls').waitFor({state:'visible'});
 assert.equal(await page.locator('#nbaStat option').count(),11);
 await page.locator('#nbaLine').fill('10');
 assert.match(await page.locator('#nbaResult').innerText(),/Fixture Player/);
 assert.match(await page.locator('#nbaResult').innerText(),/40.0%/);
 assert.match(await page.locator('#nbaResult').innerText(),/Weighted historical reference: 10.5/);
 await page.locator('#nbaOpponent').selectOption('BOS');
 assert.match(await page.locator('#nbaResult').innerText(),/H2H/);
 await page.locator('#nbaStat').selectOption('Rebounds');
 assert.match(await page.locator('#nbaResult').innerText(),/Fixture Player · Rebounds/);
 await page.locator('#nbaSearch').fill('no match');
 assert.match(await page.locator('#nbaResult').innerText(),/Select a player/);
 await page.locator('#nbaSearch').fill('123');
 assert.match(await page.locator('#nbaResult').innerText(),/Fixture Player/);
 await upload([...rows,rows[0]]);
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Import failed'));
 assert.equal(await page.locator('#nbaControls').isVisible(),false);
 assert.equal(await page.locator('#nbaResult').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: NBA local import, search, stat/line changes, historical opponent, invalid import isolation');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
