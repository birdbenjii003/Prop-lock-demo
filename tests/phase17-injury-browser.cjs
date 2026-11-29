'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const url=process.env.PROP_LOCK_URL||'http://127.0.0.1:8765/';
async function main(){
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 fs.mkdirSync('test-results',{recursive:true});
 try{
  assert.equal((await page.goto(url,{waitUntil:'domcontentloaded'})).status(),200);
  await page.waitForFunction(()=>typeof deepDiveInjuryPayloads!=='undefined'&&deepDiveInjuryPayloads.length===3&&nflSource==='hosted'&&importedProps.length>0,null,{timeout:90000});
  const ids=await page.evaluate(()=>{
   const covered=new Set(deepDiveInjuryPayloads.flatMap(p=>p.comparisons.map(r=>'id:'+r.player_id)));
   const profiles=playerGroups();
   return {covered:profiles.filter(g=>covered.has(g.key)).map(g=>({key:g.key,name:g.name})),missing:profiles.filter(g=>!covered.has(g.key)&&g.key.startsWith('id:')).map(g=>({key:g.key,name:g.name}))};
  });
  assert.ok(ids.covered.length>=2);assert.ok(ids.missing.length);
  // The profile handler starts smooth scrolling while research markup is replaced.
  // Wait for scrolling to settle, then use a real pointer click (never force).
  async function tab(id){
   const target=page.locator('[data-deep-dive-tab="'+id+'"]');
   await target.waitFor({state:'visible'});
   await target.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'}));
   await page.waitForFunction(id=>{
    const el=document.querySelector('[data-deep-dive-tab="'+id+'"]');
    if(!el)return false;
    const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    return el.contains(document.elementFromPoint(x,y));
   },id,{timeout:15000});
   await target.click({timeout:15000});
   await page.waitForFunction(id=>document.querySelector('[data-deep-dive-tab="'+id+'"]')?.getAttribute('aria-pressed')==='true',id);
  }
  async function select(g){
   await page.locator('#search').fill(g.name);
   await page.locator('[data-profile="'+encodeURIComponent(g.key)+'"]').click();
   await tab('overview');
  }
  const content=page.locator('.dd3-content');
  await select(ids.covered[0]);
  const baseline=await content.innerText();
  await tab('injury');
  await content.getByText('Historical teammate injury research',{exact:true}).waitFor();
  assert.match(await content.innerText(),/projection adjustments are disabled/);
  const expected=await page.evaluate(()=>injuryResearchLookup(deepDiveInjuryPayloads,activeProfile.slice(3)).rows.length);
  assert.ok(expected>0);assert.equal(await content.locator('tbody tr').count(),expected);
  await content.locator('details summary').first().click();
  await page.screenshot({path:'test-results/phase17-injury-mobile.png'});
  await tab('overview');
  assert.equal(await content.innerText(),baseline);
  console.log('PASS: real archive, mobile navigation and unchanged overview after tab switch');
  await select(ids.covered[1]);
  await tab('injury');
  const next=await page.evaluate(()=>injuryResearchLookup(deepDiveInjuryPayloads,activeProfile.slice(3)).rows.length);
  assert.equal(await content.locator('tbody tr').count(),next);
  await select(ids.missing[0]);
  await tab('injury');
  assert.match(await content.innerText(),/No eligible historical comparisons/);
  console.log('PASS: player switching and absent historical evidence');
  await select(ids.covered[0]);
  const beforeFailure=await content.innerText();
  await page.route('**/data/injury-research/injury-2025.json',r=>r.fulfill({status:503,body:'unavailable'}));
  await page.evaluate(()=>loadDeepDiveInjuryResearch());
  assert.equal(await content.innerText(),beforeFailure);
  await tab('injury');
  assert.match(await content.innerText(),/archive unavailable or invalid/);
  assert.equal(await content.locator('tbody tr').count(),0);
  await page.unroute('**/data/injury-research/injury-2025.json');
  await page.evaluate(()=>loadDeepDiveInjuryResearch());
  assert.equal(await content.locator('tbody tr').count(),expected);
  assert.deepEqual(errors,[]);
  console.log('PASS: failure isolation, recovery, no browser exceptions');
 }catch(e){
  await page.screenshot({path:'test-results/phase17-failure.png',fullPage:false}).catch(()=>{});
  fs.writeFileSync('test-results/phase17-failure.json',JSON.stringify({error:String(e.stack||e),pageErrors:errors},null,2));
  throw e;
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
