'use strict';
const http=require('node:http'),fs=require('node:fs');
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const server=http.createServer((req,res)=>{
 const name=req.url==='/'?'nba.html':req.url.slice(1);
 if(!/^(nba\.html|scripts\/nba-[a-z-]+\.js)$/.test(name)){res.writeHead(404);res.end();return;}
 fs.readFile(name,(err,data)=>{if(err){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':'text/html');res.end(data);});
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/');
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('No saved dataset'));
 const rows=Array.from({length:10},(_,i)=>({playerId:'123',gameId:String(i+1),name:'Fixture Player',team:'ATL',opponent:i%2?'BOS':'NYK',date:'2025-11-'+String(i+1).padStart(2,'0'),completed:true,minutes:30,points:i*2,rebounds:5,assists:4,threes:0,steals:1,blocks:0,turnovers:1}));
 const upload=async rows=>page.locator('#nbaFile').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(rows))});
 if(process.env.NBA_REAL_CSV){
  await page.locator('#nbaFile').setInputFiles(process.env.NBA_REAL_CSV);
  await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('CSV coverage: 30 teams'),{},{timeout:60000});
  await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Saved on this browser'));
  assert.ok(await page.locator('#nbaPlayer option').count()>=400);
  assert.equal(await page.locator('#nbaStat option').count(),11);
  await page.locator('#nbaLine').fill('20');
  assert.match(await page.locator('#nbaResult').innerText(),/Weighted historical reference/);
  await page.reload();
  await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Automatically restored local dataset'));
  assert.ok(await page.locator('#nbaPlayer option').count()>=400);
  await page.locator('#nbaForget').click();
  await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Saved dataset cleared'));
  console.log('PASS: real historical NBA CSV import and restored player coverage');
 }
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
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Saved on this browser'));
 await page.reload();
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Automatically restored local dataset'));
 await page.locator('#nbaLine').fill('10');
 assert.match(await page.locator('#nbaResult').innerText(),/Fixture Player/);
 await page.locator('#nbaForget').click();
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Saved dataset cleared'));
 await page.reload();
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('No saved dataset'));
 assert.equal(await page.locator('#nbaControls').isVisible(),false);
 await upload(rows);
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Saved on this browser'));
 await upload([...rows,rows[0]]);
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('Import failed'));
 assert.equal(await page.locator('#nbaControls').isVisible(),false);
 assert.equal(await page.locator('#nbaResult').isVisible(),false);
 await page.reload();
 await page.waitForFunction(()=>document.getElementById('nbaStatus').textContent.includes('No saved dataset'));
 assert.equal(await page.locator('#nbaControls').isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: NBA local import, search, stat/line changes, historical opponent, invalid import isolation');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
