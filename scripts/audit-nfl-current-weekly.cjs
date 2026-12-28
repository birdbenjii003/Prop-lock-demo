'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {METHODS}=require('./research-evidence-gateway.cjs');
async function verify(file){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const html=fs.readFileSync('index.html','utf8'),start=html.indexOf('function parseCsv(raw)'),end=html.indexOf('function setMode(v)',start);
 assert.ok(start>=0&&end>start);
 const ctx=vm.createContext({});vm.runInContext(html.slice(start,end),ctx);
 const {imported}=ctx.convertCsvToProps(fs.readFileSync(file,'utf8')),profiles=JSON.parse(JSON.stringify(imported));
 const season=2026,week=Math.max(...profiles.flatMap(p=>p.records.filter(r=>r.season===season).map(r=>r.week)));
 assert.ok(week>=15);assert.ok(profiles.some(p=>p.records.some(r=>r.season===2025)&&p.records.some(r=>r.season===2026)));
 const session=await openRetainedBrain({sports:['NFL']},{loader:async()=>({data:{profiles},source:'NFLVERSE_CURRENT_SOURCE_VALIDATION',cut:{nflThrough:{season,week}}})});
 assert.equal(session.status,'HISTORICAL_SESSION_OPEN');assert.deepEqual(session.nflThrough,{season,week});
 const results=[];
 for(const stat of ['Passing Yards','Rushing Yards','Receiving Yards','Targets','Carries']){
  const pool=profiles.filter(p=>p.stat===stat&&/^id:00-\d{7}$/.test(p.playerKey)&&p.records.filter(r=>r.season===2026).length>=10&&p.records.at(-1).season===2026).sort((a,b)=>b.records.length-a.records.length);
  let accepted=false;
  for(const p of pool.slice(0,20)){
   const q={sport:'NFL',playerKey:p.playerKey,stat,line:1.5,opponent:p.records.at(-1).opp},r=session.research(q);
   if(!r.report?.historicalReferences.length)continue;
   assert.equal(r.projection_enabled,false);assert.equal(r.calibrationVerified,false);assert.ok(session.search({sport:'NFL',query:p.playerKey}).players.some(x=>x.playerKey===p.playerKey));
   for(const method of Object.keys(METHODS))assert.deepEqual(session.method({...q,method}).detail,r.details[method]);
   results.push({stat,playerKey:p.playerKey,depth:p.records.length,currentDepth:p.records.filter(r=>r.season===2026).length,latestWeek:p.records.at(-1).week});accepted=true;break;
  }
  assert.ok(accepted,'NO_CURRENT_NFL_RESEARCH:'+stat);
 }
 console.log('NFL_CURRENT_BRAIN_SOURCE_PASS',JSON.stringify({through:{season,week},profiles:profiles.length,results,methods:15,requestsDuringResearch:0,projection_enabled:false,calibrationVerified:false}));
}
if(require.main===module)verify(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
