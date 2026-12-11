'use strict';
const {selectGame,pregame}=require('./mlb-current-context.cjs');
const {run}=require('./mlb-research.cjs');
const {TEAMS}=require('./mlb-coverage-collector.cjs');
async function acquire({team,playerId,role,gameId=null,fetcher=fetch,clock=Date.now}={}){
 let requests=0;
 const fail=reason=>({status:'UNAVAILABLE',reason,requests,adjustment:null});
 if(!TEAMS.includes(team)||!Number.isSafeInteger(playerId)||playerId<=0||!['BATTER','PITCHER'].includes(role)||(gameId!==null&&(!Number.isSafeInteger(gameId)||gameId<=0)))return fail('INVALID_CONTEXT_INPUT');
 async function get(path,limit){
  if(++requests>2)throw Error('REQUEST_LIMIT');
  const response=await fetcher('https://statsapi.mlb.com/api/'+path,{redirect:'error',signal:AbortSignal.timeout(12000),cache:'no-store'});
  if(!response.ok)throw Error('SOURCE_HTTP_ERROR');
  const reader=response.body.getReader(),parts=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('RESPONSE_LIMIT');parts.push(value);}}finally{await reader.cancel().catch(()=>{});}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}return JSON.parse(new TextDecoder().decode(bytes));
 }
 try{
  const start=clock(),day=t=>new Date(t).toISOString().slice(0,10);
  const raw=await get('v1/schedule?sportId=1&teamId='+team+'&startDate='+day(start-86400000)+'&endDate='+day(start+8*86400000)+'&gameType=R&hydrate=probablePitcher',4000000);
  const now=clock(),fetchedAt=new Date(start).toISOString();
  const game=selectGame(raw,{team,gameId,now,fetchedAt});
  if(game.status!=='SCHEDULED_GAME')return {...game,requests};
  const feedStart=clock(),feed=await get('v1.1/game/'+game.gameId+'/feed/live',12000000);
  const context=pregame(feed,game,{now:clock(),fetchedAt:new Date(feedStart).toISOString(),playerId,role});
  return { ...context,requests,game,playerId,role,source:'MLB_STATS_API'};
 }catch(e){return fail('SOURCE_UNAVAILABLE');}
}
async function research(rows,options,{fetcher=fetch,clock=Date.now,team,gameId=null}={}){
 const historical=run(rows,options);
 if(!historical.deepDive)return historical;
 const now=clock();
 if(options.asOf!==new Date(now).toISOString().slice(0,10))return {...historical,currentContext:{status:'UNAVAILABLE',reason:'HISTORICAL_RESEARCH_DATE',requests:0}};
 // Team is an explicit user selection, not inferred from historical membership.
 const currentContext=await acquire({team,gameId,playerId:Number(options.playerKey.slice(4)),role:options.role,fetcher,clock});
 if(currentContext.status==='PREGAME_SOURCE_CONTEXT'&&options.opponent!=null&&Number(options.opponent)!==currentContext.opponent)return {...historical,currentContext:{status:'UNAVAILABLE',reason:'RESEARCH_OPPONENT_CONFLICT',requests:currentContext.requests}};
 return {...historical,currentContext,contextAdjustmentsEnabled:false};
}
module.exports={acquire,research};
