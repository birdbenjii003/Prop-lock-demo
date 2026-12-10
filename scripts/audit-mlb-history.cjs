'use strict';
const assert=require('node:assert/strict');
const {schedule,normalize}=require('./mlb-history-foundation.cjs');
const {collect}=require('./mlb-coverage-collector.cjs');
let requests=0;
async function get(path){
 if(++requests>25)throw Error('Request budget exceeded');
 const res=await fetch('https://statsapi.mlb.com/api/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('MLB HTTP '+res.status);
 const reader=res.body.getReader();let size=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Response limit exceeded');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
async function main(){
 const games=schedule(await get('schedule?sportId=1&startDate=2026-09-01&endDate=2026-09-07&gameType=R'));
 assert.ok(games.length>=8,'Insufficient final regular-season games');
 const cache=new Map();
 const coverage=await collect(games,{cache,limit:24,load:g=>get('game/'+g.gameId+'/boxscore')});
 const replay=await collect(games,{cache,limit:0,load:()=>{throw Error('Unexpected request');}});
 assert.deepEqual(replay.completed.slice().sort(),coverage.completed.slice().sort());
 assert.equal(replay.requests,0);assert.equal(replay.reused,coverage.completed.length);
 assert.equal(coverage.failures.length,0);assert.equal(coverage.teamsCovered,30);
 console.log('MLB_COVERAGE_AUDIT',JSON.stringify({requests,teamsCovered:coverage.teamsCovered,teamGames:coverage.teamGames,completed:coverage.completed.length,missing:coverage.missing.length,playerRoleDepth:coverage.playerRoleDepth,reused:replay.reused,battingRows:coverage.rows.filter(r=>r.role==='BATTER').length,pitchingRows:coverage.rows.filter(r=>r.role==='PITCHER').length,withheld:coverage.withheld.reduce((a,r)=>(a[r.reason]=(a[r.reason]||0)+1,a),{}),seasonCompletenessVerified:false}));

}
main().catch(e=>{console.error(e);process.exitCode=1;});
