'use strict';
const {chromium,webkit,devices}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const files=new Set(['/mlb.html','/scripts/mlb-browser-bundle.js','/scripts/mlb-workspace.js']);
const server=http.createServer((req,res)=>{if(!files.has(req.url)){res.writeHead(404).end();return;}res.setHeader('Content-Type',req.url.endsWith('.js')?'application/javascript':'text/html');res.end(fs.readFileSync(path.join(root,req.url)));});
async function suite(engine,options,name,url){
 const browser=await engine.launch();
 try{
 const page=await browser.newPage(options),errors=[],failures=[],responses=[];let requests=0;
 const provider=u=>u.startsWith('https://statsapi.mlb.com/');
 page.on('pageerror',e=>errors.push(e.message));
 page.on('request',r=>{if(provider(r.url()))requests++;});
 page.on('requestfailed',r=>{if(provider(r.url()))failures.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText});});
 page.on('response',r=>{if(provider(r.url()))responses.push({path:new URL(r.url()).pathname,status:r.status()});});
 await page.goto(url);
 await page.locator('#team').selectOption('147');
 await page.locator('#end').fill('2026-09-07');
 await page.locator('#load').click();
 await page.waitForFunction(()=>!document.querySelector('#load').disabled,{},{timeout:180000});
 const status=await page.locator('#status').textContent();
 console.log('MLB_REAL_SOURCE_LOAD',JSON.stringify({name,status,requests,responses,failures,errors}));
 const match=status.match(/^(\d+) \/ (\d+) sampled games accepted/);
 assert.ok(match,'Live source did not produce historical data: '+status);
 const accepted=Number(match[1]),sample=Number(match[2]);
 assert.ok(accepted>=5&&accepted===sample&&sample<=12,'Incomplete real-game sample');
 assert.equal(requests,1+sample);assert.equal(failures.length,0);
 const profiles=await page.locator('#player option').evaluateAll(els=>els.map(e=>({value:e.value,label:e.textContent})));
 const pick=role=>profiles.filter(p=>p.label.includes('— '+role+' · ')).sort((a,b)=>Number(b.label.match(/(\d+) games$/)?.[1])-Number(a.label.match(/(\d+) games$/)?.[1]))[0];
 const batter=pick('BATTER'),pitcher=pick('PITCHER');assert.ok(batter&&pitcher);
 const read=async()=>JSON.parse(await page.locator('#output').textContent());
 await page.locator('#player').selectOption(batter.value);await page.locator('#stat').selectOption('hits');await page.locator('#line').fill('1.5');
 await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('projection_enabled'));
 assert.equal((await read()).projection_enabled,false);
 await page.locator('[data-view=deepDive]').click();const d=await read();assert.ok(d.all.games>=5&&Number.isFinite(d.all.average));
 await page.locator('[data-view=scenarios]').click();const s=await read();assert.ok(Number.isFinite(s.rate));
 await page.locator('[data-view=traitMatch]').click();const t=await read();assert.equal(typeof t.status,'string');
 await page.locator('#player').selectOption(pitcher.value);await page.locator('#stat').selectOption('strikeouts');await page.locator('#line').fill('4.5');
 await page.locator('[data-view=deepDive]').click();await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#output').textContent.includes('"all"'));
 const p=await read();assert.ok(p.all.games>0&&Number.isFinite(p.all.average));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'Horizontal overflow');
 assert.deepEqual(errors,[]);assert.equal(requests,1+sample);
 console.log('MLB_REAL_BROWSER_ACCEPTANCE',JSON.stringify({name,accepted,profiles:profiles.length,batterGames:d.all.games,pitcherGames:p.all.games,traitStatus:t.status,requests}));
 }finally{await browser.close();}
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port+'/mlb.html';try{await suite(chromium,{viewport:{width:1280,height:800}},'desktop-chromium',url);await suite(webkit,devices['iPhone 13'],'mobile-webkit',url);}finally{server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
