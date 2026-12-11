'use strict';
const assert=require('node:assert/strict');
const {schedule,collect,fields}=require('./nhl-history-foundation.cjs');
let requests=0;
async function get(path){
 if(++requests>13)throw Error('Request budget exceeded');
 const r=await fetch('https://api-web.nhle.com/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 const reader=r.body.getReader(),parts=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Response limit');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
(async()=>{
 const games=schedule(await get('club-schedule-season/TOR/20252026')).slice(0,12);
 assert.equal(games.length,12);
 const x=await collect(games,{load:g=>get('gamecenter/'+g.gameId+'/boxscore'),limit:12});
 const reasons={};for(const r of x.withheld)reasons[r.reason]=(reasons[r.reason]||0)+1;
 console.log('NHL_HISTORY_AUDIT',JSON.stringify({requests,games:x.completed.length,teams:x.teamsCovered,skaters:x.rows.filter(r=>r.role==='SKATER').length,goalies:x.rows.filter(r=>r.role==='GOALIE').length,playerDepth:x.playerDepth,withheld:reasons,failures:x.failures,fields,seasonCompletenessVerified:false}));
 assert.equal(x.completed.length,12,'Incomplete real game sample');
 assert.ok(x.playerDepth[5]>0);
 assert.ok(x.rows.every(r=>r.stats&&r.seconds>0));
 assert.ok(requests<=13);
})().catch(e=>{console.error(e);process.exitCode=1;});
