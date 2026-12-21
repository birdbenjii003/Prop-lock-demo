'use strict';
// Independent ESPN schema probe. Does not call SportsGameOdds or assert a provider match.
const {compareSchedule}=require('./prop-lock-market-schedule.cjs');
const {createRosterSource}=require('./prop-lock-market-roster.cjs');
async function main(){
 const now=Date.now(),date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now)).replace(/-/g,'');
 if(!/^\d{8}$/.test(date))throw Error('INVALID_DATE');
 const response=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates='+date+'&limit=100',{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok||!response.body)throw Error('SCOREBOARD_REQUEST_FAILED');
 const reader=response.body.getReader();let bytes=0,chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>2*1024*1024){await reader.cancel();throw Error('SCOREBOARD_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!Array.isArray(data.events)||data.events.length>100)throw Error('SCOREBOARD_SCHEMA');
 const game=data.events.find(e=>e?.status?.type?.name==='STATUS_SCHEDULED'&&Date.parse(e.date)>Date.now());
 if(!game){console.log('INDEPENDENT_SOURCE_PROBE',JSON.stringify({status:'NO_UPCOMING_NBA_GAME',events:data.events.length,requests:1,marketValidation:false}));return;}
 const competitors=game.competitions?.[0]?.competitors??[],h=competitors.find(c=>c.homeAway==='home')?.team,a=competitors.find(c=>c.homeAway==='away')?.team;
 const m={sport:'NBA',startsAt:new Date(game.date).toISOString(),providerHomeId:'SCHEMA_TEST_HOME',providerAwayId:'SCHEMA_TEST_AWAY',providerHomeName:h?.displayName,providerAwayName:a?.displayName,providerTeamId:'SCHEMA_TEST_HOME',providerOpponentId:'SCHEMA_TEST_AWAY'};
 const schedule=compareSchedule(data,m,Date.now());if(schedule.status!=='INDEPENDENT_SCHEDULE_MATCH'){console.log('INDEPENDENT_SOURCE_PROBE',JSON.stringify({status:schedule.status,reason:schedule.reason,requests:1,marketValidation:false}));process.exitCode=1;return;}
 const r=await createRosterSource({env:{PROP_LOCK_ROSTER_ENABLED:'true'}}).check({markets:[m],scheduleReview:{...schedule,fetchedAt:new Date().toISOString()}});
 const ok=r.rosterReview?.status==='ROSTER_COMPARISON_COMPLETE';
 console.log('INDEPENDENT_SOURCE_PROBE',JSON.stringify({status:ok?'LIVE_NBA_SOURCE_SCHEMA_CONFIRMED':'ROSTER_SCHEMA_NOT_CONFIRMED',scheduleStatus:schedule.status,rosterStatus:r.rosterReview?.status??null,reason:r.rosterReview?.reason??null,requests:1+(r.rosterRequests??0),marketValidation:false}));
 if(!ok)process.exitCode=1;
}
main().catch(e=>{console.log('INDEPENDENT_SOURCE_PROBE',JSON.stringify({status:'SOURCE_UNAVAILABLE',reason:/^[A-Z_]+$/.test(e.message)?e.message:'REQUEST_OR_PARSE_FAILED',marketValidation:false}));process.exitCode=1;});
