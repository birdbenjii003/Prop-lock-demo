'use strict';
// Two known final games: direct player boxes only, not invented official team totals.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {normalize}=require('./ncaab-history-foundation.cjs'),{reconcile}=require('./ncaab-team-reconciliation.cjs');
const ids=['401823003','401928625'],base='https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=';
const eastern=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function get(id){
 const res=await fetch(base+id,{signal:AbortSignal.timeout(15000),redirect:'error',credentials:'omit'});assert.ok(res.ok,'HTTP_'+res.status);
 const reader=res.body.getReader();let bytes=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4_000_000){await reader.cancel();throw Error('BODY_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function normalizeGap(raw,id){
 const c=raw.header?.competitions?.[0],start=Date.parse(c?.date),sides=c?.competitors,home=sides?.filter(x=>x.homeAway==='home'),away=sides?.filter(x=>x.homeAway==='away');
 assert.ok(raw.header?.id===id&&c?.id===id&&Number.isFinite(start)&&c.status?.type?.name==='STATUS_FINAL'&&c.status.type.completed===true&&home?.length===1&&away?.length===1&&sides.length===2);
 const game={id,date:eastern(start),start:new Date(start).toISOString(),home:home[0].team.id,away:away[0].team.id,status:'FINAL',neutralSite:typeof c.neutralSite==='boolean'?c.neutralSite:null};
 const q=normalize(raw,game);assert.equal(q.status,'NORMALIZED_BOX_SCORE');assert.equal(q.rows.length,id===ids[0]?22:26);
 const e=reconcile(raw,q.rows);assert.equal(e.status,'RECONCILED');assert.equal(e.teams.length,2);
 const scores=Object.fromEntries(sides.map(x=>[x.team.id,Number(x.score)]));
 assert.ok(Object.values(scores).every(x=>Number.isSafeInteger(x)&&x>=0));assert.notEqual(scores[game.home],scores[game.away]);
 const checks=e.teams.map(t=>({team:t.team,teamName:sides.find(x=>x.team.id===t.team)?.team?.displayName,playerRows:q.rows.filter(r=>r.team===t.team).length,pointsSum:q.rows.filter(r=>r.team===t.team).reduce((s,r)=>s+r.points,0),score:scores[t.team],missingStats:Object.entries(t.checks).filter(([,v])=>v.source===null).map(([k])=>k),availableStats:Object.entries(t.checks).filter(([,v])=>v.source!==null).map(([k])=>k),scoreConflict:t.scoreConflict}));
 assert.ok(checks.every(t=>!t.scoreConflict&&t.pointsSum===t.score&&t.playerRows>=5),'INDIVIDUAL_POINTS_FAIL_TEAM_SCORE');
 return {game:{...game,periods:q.periods,scores},rows:q.rows,teamEvidence:{...e,date:game.date},checks};
}
async function main(file){
 const cases=[];for(const id of ids){const q=normalizeGap(await get(id),id);cases.push(q);}
 const data={schemaVersion:1,source:'ESPN_FINAL_SUMMARY_PARTIAL_TEAM_BOX',cases:cases.map(({checks,...q})=>q)};
 const bytes=JSON.stringify(data);fs.writeFileSync(file,bytes,{mode:0o600});
 console.log('NCAAB_GAP_PLAYER_RECOVERY_PASS',JSON.stringify({sha256:hash(bytes),cases:cases.map(q=>({game:q.game,rows:q.rows.length,checks:q.checks})),rows:cases.reduce((s,q)=>s+q.rows.length,0),requests:2,paidRequests:0,teamTotalsComplete:false,projection_enabled:false}));
}
if(require.main===module)main(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1;});
module.exports={normalizeGap};
