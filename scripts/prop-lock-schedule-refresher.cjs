'use strict';
// Opt-in public schedule refresh. Does not call market, weather, roster, or personnel providers.
const {ROUTES}=require('./prop-lock-game-day-schedule.cjs');
const MIN=15*60*1000,MAX=24*60*60*1000;
function createScheduleRefresher({gameDaySource,env=process.env,clock=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}={}){
 const enabled=env.PROP_LOCK_SCHEDULE_AUTO_REFRESH==='true';
 const raw=env.PROP_LOCK_SCHEDULE_REFRESH_MINUTES??'15',sports=(env.PROP_LOCK_SCHEDULE_REFRESH_SPORTS??Object.keys(ROUTES).join(',')).split(',');
 const interval=Number(raw)*60000,valid=/^[1-9]\d{0,3}$/.test(raw)&&interval>=MIN&&interval<=MAX&&sports.length<=6&&sports.length>0&&new Set(sports).size===sports.length&&sports.every(s=>Object.hasOwn(ROUTES,s));
 let timer=null,running=false,stopped=true,last=null;
 const configured=()=>enabled&&valid&&gameDaySource.enabled();
 function state(){return {configured:configured(),active:!stopped,intervalMinutes:valid?interval/60000:null,sports:valid?sports.slice():[],last,paidRequests:0};}
 async function tick(){
  if(stopped||running||!configured())return;
  running=true;const started=clock(),results=[];
  try{for(const sport of sports){if(stopped)break;try{const r=await gameDaySource.snapshot({sport});results.push({sport,status:r.status,reason:r.reason??null,requests:r.requests??0});if(r.reason==='SCOREBOARD_RATE_LIMIT_OR_ACCESS')break;}catch{results.push({sport,status:'UNAVAILABLE',reason:'SCHEDULE_REFRESH_FAILED',requests:0});break;}}}
  finally{running=false;last={startedAt:new Date(started).toISOString(),finishedAt:new Date(clock()).toISOString(),results};if(!stopped){timer=setTimer(tick,interval);timer?.unref?.();}}
 }
 function start(){if(!configured()||!stopped)return false;stopped=false;timer=setTimer(tick,0);timer?.unref?.();return true;}
 function stop(){stopped=true;if(timer!==null)clearTimer(timer);timer=null;}
 return {configured,state,start,stop};
}
module.exports={createScheduleRefresher};
