'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {importMarkets}=require('./prop-lock-market-import.cjs');
const {createMarketSource}=require('./prop-lock-sgo-source.cjs');
const {reviewProviderSnapshot}=require('./prop-lock-provider-identity.cjs');
const {loadCrosswalk}=require('./prop-lock-identity-crosswalk.cjs');
const {loadNativeCandidates}=require('./prop-lock-native-id-candidates.cjs');
const {createScheduleSource,attachScheduleReview}=require('./prop-lock-market-schedule.cjs');
const {createRosterSource}=require('./prop-lock-market-roster.cjs');
const {createAvailabilitySource}=require('./prop-lock-market-availability.cjs');
const {createGameDaySource}=require('./prop-lock-game-day-schedule.cjs');
const {createScheduleRefresher}=require('./prop-lock-schedule-refresher.cjs');
const {createWeatherSource}=require('./prop-lock-game-day-weather.cjs');
const {createPersonnelSource}=require('./prop-lock-game-day-personnel.cjs');
const {createScenarioContextSource,attachProviderScenario,validGameDayPlayer,reviewGameDayPlayer}=require('./prop-lock-game-day-scenarios.cjs');
const {randomUUID}=require('node:crypto');
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
// Explicit aliases already used by the NBA historical collector.
const TEAM_CODES=new Set('ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS'.split(' '));
const ALIASES={GS:'GSW',NY:'NYK',NO:'NOP',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'};
const teamCode=x=>{const c=Object.hasOwn(ALIASES,x)?ALIASES[x]:x;return TEAM_CODES.has(c)?c:null;};
const fresh=(x,now,ttl)=>{const t=timestamp(x);return t!==null&&t<=now&&now-t<ttl;};
const flags={projection_enabled:false,marketLineVerified:false,upcomingMatchupVerified:false,calibrationVerified:false,currentRosterVerified:false,upcomingAvailabilityVerified:false};
function providerCandidates(snapshot,now){
 const s=snapshot?.scheduleReview,first=snapshot?.markets?.[0],start=timestamp(s?.startsAt);
 if(snapshot?.status!=='PROVIDER_SNAPSHOT_UNVERIFIED'||!Array.isArray(snapshot.markets)||snapshot.markets.length>20||!first||!fresh(snapshot.capturedAt,now,600000)||s?.status!=='INDEPENDENT_SCHEDULE_MATCH'||s.source!=='ESPN'||s.sport!=='NBA'||!fresh(s.fetchedAt,now,600000)||start===null||start<=now||snapshot.rosterReview?.status!=='ROSTER_COMPARISON_COMPLETE'||!fresh(snapshot.rosterFetchedAt,now,600000))return null;
 const home=teamCode(s.espnHomeCode),away=teamCode(s.espnAwayCode);
 if(!home||!away||home===away)return null;
 const candidates=[],rows=snapshot.markets.map((m,i)=>{
  const h=m.historicalIdentity,a=m.availabilityEvidence,side=m.providerTeamId===first.providerHomeId&&m.providerOpponentId===first.providerAwayId?'home':m.providerTeamId===first.providerAwayId&&m.providerOpponentId===first.providerHomeId?'away':null;
  const team=side==='home'?home:away,opponent=side==='home'?away:home;
  const row={id:'market-'+i,player:m.playerName,sport:m.sport,stat:m.stat,line:m.line,bookmaker:m.bookmaker,opponent:null,observedAt:m.observedAt,availabilityEvidence:a??{status:'UNKNOWN',reason:'INJURY_CONTEXT_NOT_AVAILABLE'},...flags};
  let reason=null;
  if(m.sport!=='NBA'||!['eventId','providerHomeId','providerAwayId','providerHomeName','providerAwayName'].every(k=>m[k]===first[k])||timestamp(m.startsAt)!==start||!side)reason='PROVIDER_EVENT_CONFLICT';
  else if(!fresh(m.observedAt,now,900000)||timestamp(m.observedAt)>=start)reason='LINE_OBSERVATION_EXPIRED';
  else if(h?.status!=='HISTORICAL_CANDIDATE_ONLY'||m.rosterEvidence?.status!=='ROSTER_ID_AND_NAME_CORROBORATED'||!/^nba:\d{1,10}$/.test(h.playerKey??'')||h.canonicalStat!==m.stat||m.role!==null||!Number.isFinite(m.line)||m.line<0)reason='CORROBORATED_IDENTITY_REQUIRED';
  else if(h.latestObservedTeam!==team||h.crosswalkStatus==='CONSISTENT'&&(h.mappedTeam!==team||h.mappedOpponent!==opponent))reason='HISTORICAL_TEAM_OR_MAPPING_CONFLICT';
  else if(a?.status==='REPORTED_CONCERN_REVIEW_ONLY'||['OUT','DOUBTFUL','INJURED_RESERVE','SUSPENSION'].includes(a?.designation))reason='REPORTED_AVAILABILITY_CONCERN';
  else if(a?.status==='UNAVAILABLE'&&/IDENTITY|CONFLICT/.test(a.reason??''))reason='INJURY_IDENTITY_CONFLICT';
  if(reason)return {...row,status:'WITHHELD',reason,researchIndex:null};
  candidates.push({id:row.id,sport:'NBA',playerKey:h.playerKey,stat:h.canonicalStat,line:m.line,opponent});
  return {...row,opponent,status:'READY',reason:null,researchIndex:null};
 });
 return {candidates,rows};
}
function researchProviderSnapshot(session,snapshot,now){
 const plan=providerCandidates(snapshot,now);
 if(!plan)return {status:'UNAVAILABLE',reason:'FRESH_CORROBORATED_SNAPSHOT_REQUIRED',...flags};
 const scan=plan.candidates.length?session.scan({candidates:plan.candidates}):null;
 const rows=plan.rows.map(r=>{if(r.status!=='READY')return r;const x=scan?.rows?.find(x=>x.id===r.id);return {...r,status:x?.status??'UNAVAILABLE',reason:x?.reason??(!x?'RESEARCH_UNAVAILABLE':null),researchIndex:x?.researchIndex??null};});
 return {status:'PROVIDER_HISTORICAL_RESEARCH',capturedAt:snapshot.capturedAt,rows,researches:scan?.researches??[],counts:{submitted:rows.length,withheld:rows.filter(r=>r.status==='WITHHELD').length,researchCompleted:rows.filter(r=>Number.isInteger(r.researchIndex)&&r.status!=='UNAVAILABLE').length},...flags};
}
const ROOT=path.join(__dirname,'..','research-ui');
const files={'/':['index.html','text/html; charset=utf-8'],'/research.css':['research.css','text/css; charset=utf-8'],'/research.js':['research.js','text/javascript; charset=utf-8']};
const limit=16384;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
function send(res,status,data){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
const error=(res,status,reason)=>send(res,status,{status:'UNAVAILABLE',reason});
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))throw Error('JSON_REQUIRED');
 let size=0,chunks=[];
 for await(const c of req){size+=c.length;if(size>limit)throw Error('REQUEST_TOO_LARGE');chunks.push(c);}
 let x;try{x=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('INVALID_JSON');}
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('INVALID_INPUT');return x;
}
function createResearchServer(session,{marketSource=createMarketSource(),identityCrosswalk=loadCrosswalk(),espnIdentityCrosswalk=loadCrosswalk(process.env.PROP_LOCK_ESPN_IDENTITY_CROSSWALK_FILE||null),nativeIdCandidates=loadNativeCandidates(),scheduleSource=createScheduleSource(),rosterSource=createRosterSource(),availabilitySource=createAvailabilitySource(),gameDaySource=createGameDaySource(),weatherSource=createWeatherSource({gameDaySource}),personnelSource=createPersonnelSource({gameDaySource}),scenarioContextSource=createScenarioContextSource({gameDaySource,weatherSource,personnelSource}),scheduleRefresher=createScheduleRefresher({gameDaySource}),clock=Date.now}={}){
 if(!session||!Array.isArray(session.coverage))throw Error('RETAINED_SESSION_REQUIRED');
 let retained=null,generation=0;
 const server=http.createServer(async(req,res)=>{
  // Local-only: reject external Host headers and cross-origin requests.
  const local=req.socket.localPort,host=req.headers.host;
  if(!['127.0.0.1:'+local,'localhost:'+local].includes(host))return error(res,403,'LOCAL_HOST_REQUIRED');
  if(req.headers.origin&&req.headers.origin!=='http://'+host)return error(res,403,'SAME_ORIGIN_REQUIRED');
  const url=req.url;
  if(req.method==='GET'&&Object.hasOwn(files,url)){
   const [name,type]=files[url];res.writeHead(200,{...headers,'Content-Type':type});return res.end(fs.readFileSync(path.join(ROOT,name)));
  }
  if(req.method==='GET'&&url==='/api/session')return send(res,200,{status:session.status,asOf:session.asOf,nflThrough:session.nflThrough,coverage:session.coverage,providerConfigured:marketSource.enabled(),gameDayConfigured:gameDaySource.enabled(),weatherConfigured:weatherSource.enabled(),personnelConfigured:personnelSource.enabled(),gameDayScenariosConfigured:scenarioContextSource.enabled(),scheduleRefresh:scheduleRefresher.state(),projection_enabled:false,marketLineVerified:false,calibrationVerified:false});
  const methods={'/api/search':'search','/api/research':'research','/api/method':'method','/api/scan':'scan','/api/market-import':'marketImport','/api/provider-markets':'providerMarkets','/api/provider-research':'providerResearch','/api/game-day-schedule':'gameDay','/api/game-day-weather':'gameDayWeather','/api/game-day-personnel':'gameDayPersonnel','/api/game-day-scenarios':'gameDayScenarios'};
  if(req.method!=='POST'||!Object.hasOwn(methods,url))return error(res,404,'NOT_FOUND');
  try{
   const x=await body(req),method=methods[url];
   if(method==='gameDay')return send(res,200,await gameDaySource.snapshot(x));
   if(method==='gameDayWeather')return send(res,200,await weatherSource.snapshot(x));
   if(method==='gameDayPersonnel')return send(res,200,await personnelSource.snapshot(x));
   if(method==='gameDayScenarios'){
    if(!Object.hasOwn(x,'playerKey'))return send(res,200,await scenarioContextSource.snapshot(x));
    if(Object.keys(x).length!==3||!validGameDayPlayer(x.sport,x.playerKey)||typeof x.eventId!=='string'||!/^[1-9]\d{0,11}$/.test(x.eventId))return error(res,400,'INVALID_PLAYER_IDENTITY_SELECTION');
    const context=await scenarioContextSource.snapshot({sport:x.sport,eventId:x.eventId});
    return send(res,200,{...context,playerIdentity:reviewGameDayPlayer(session,context,x,clock(),espnIdentityCrosswalk,nativeIdCandidates)});
   }
   if(method==='providerMarkets'){
    const seq=++generation;retained=null;
    const result=await availabilitySource.check(await rosterSource.check(await attachScheduleReview(reviewProviderSnapshot(session,await marketSource.snapshot(x),{crosswalk:identityCrosswalk}),scheduleSource)));
    const plan=providerCandidates(result,clock());
    if(seq===generation&&plan?.candidates.length){const id=randomUUID();retained={id,snapshot:result};return send(res,200,{...result,researchSnapshotId:id,researchEligible:plan.candidates.length});}
    return send(res,200,result);
   }
   if(method==='providerResearch'){
    if(Object.keys(x).length!==1||typeof x.snapshotId!=='string'||!retained||x.snapshotId!==retained.id)return send(res,200,{status:'UNAVAILABLE',reason:'CURRENT_SNAPSHOT_ID_REQUIRED',...flags});
    const held=retained,s=held.snapshot.scheduleReview;let context=null;
    if(scenarioContextSource.enabled()&&providerCandidates(held.snapshot,clock())&&s?.sport==='NBA'&&typeof s.eventId==='string')context=await scenarioContextSource.snapshot({sport:s.sport,eventId:s.eventId});
    if(retained!==held)return send(res,200,{status:'UNAVAILABLE',reason:'CURRENT_SNAPSHOT_ID_REQUIRED',...flags});
    return send(res,200,attachProviderScenario(researchProviderSnapshot(session,held.snapshot,clock()),held.snapshot,context,clock()));
   }
   const result=method==='marketImport'?importMarkets(session,x):session[method](x);return send(res,200,result);
  }catch(e){if(!res.destroyed)error(res,400,['JSON_REQUIRED','REQUEST_TOO_LARGE','INVALID_JSON','INVALID_INPUT'].includes(e.message)?e.message:'REQUEST_FAILED');}
 });
 server.on('listening',()=>scheduleRefresher.start());server.on('close',()=>scheduleRefresher.stop());return server;
}
async function main(){
 const session=await openRetainedBrain({}, {loader:sport=>require('./multisport-retained-audit.cjs').load(sport,{approvedNBA:true})});
 const port=Number(process.env.PROP_LOCK_PORT??8787);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('INVALID_PORT');
 const server=createResearchServer(session);
 server.listen(port,'127.0.0.1',()=>console.log('Prop Lock private research: http://127.0.0.1:'+port+' — '+session.status));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={createResearchServer};
