'use strict';
// Local retained-source orchestration; no network, market discovery or forecasts.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {alignNflWeek,validateCalendar,mappedCalendar,snapshot,timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const {MAX_CANDIDATES}=require('./prop-lock-brain-scan.cjs');
const {loadAvailability,assessAvailability}=require('./prop-lock-nfl-availability.cjs');
const {loadWeather,assessWeather}=require('./prop-lock-nfl-weather.cjs');
const CONTRACT='prop-lock-nfl-automatic-research-v1';
const ROOT=path.join(__dirname,'..');
const disabled={liveFeedConnected:false,marketLineVerified:false,currentRosterVerified:false,contextVerified:false,calibrationVerified:false,projection_enabled:false,overProbability:null,underProbability:null,combinedScore:null,historicalPointInTimeVerified:false};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const word=x=>typeof x==='string'&&x.length>0&&x.length<=100&&x===x.trim();
const keys=(x,allowed)=>obj(x)&&Object.keys(x).every(k=>allowed.includes(k));
const aliases={LA:'LAR',WAS:'WSH'};
const canonical=t=>Object.hasOwn(aliases,t)?aliases[t]:t;
const read=(file,max)=>{const st=fs.statSync(file);if(!st.isFile()||st.size<1||st.size>max)throw Error('INVALID_RETAINED_FILE');return fs.readFileSync(file,'utf8');};
const readJson=file=>JSON.parse(read(file,2_000_000));
const fail=(reason,extra={})=>({contract:CONTRACT,status:'UNAVAILABLE',reason,rows:[],researches:[],...disabled,...extra});
function loadEvidence(dir,snapshotAt){
 const now=timestamp(snapshotAt);
 let schedule,calendar,archive;
 try{schedule=readJson(path.join(dir,'nfl_schedule.json'));calendar=readJson(path.join(dir,'nfl_week_calendar.json'));archive=readJson(path.join(dir,'nfl_completed_weeks.json'));}
 catch{return {reason:'NFL_RETAINED_EVIDENCE_UNAVAILABLE'};}
 const current=snapshot(schedule,now),manifest=validateCalendar(calendar,now);
 if(!current||schedule.scope!=='provider_default_scoreboard'||!manifest)return {reason:'NFL_RETAINED_EVIDENCE_INVALID'};
 if(now-current.fetched>360*60000)return {reason:'NFL_SCHEDULE_STALE'};
 const mapped=current.events.map(e=>mappedCalendar(e,manifest));
 if(mapped.some(e=>!e)||new Set(mapped.map(e=>e.week)).size!==1)return {reason:'NFL_CURRENT_WEEK_ALIGNMENT_FAILED'};
 const week=mapped[0].week,expected=new Set([...manifest.ids.values()].filter(g=>g.week===week).map(g=>g.id));
 if(mapped.length!==expected.size||mapped.some(e=>!expected.has(e.id)))return {reason:'NFL_CURRENT_WEEK_COVERAGE_INSUFFICIENT'};
 if(week<=1)return {reason:'NFL_PRIOR_REGULAR_SEASON_WEEK_UNAVAILABLE'};
 const cut={season:manifest.season,week:week-1},archiveKey=cut.season+'-'+String(cut.week).padStart(2,'0');
 if(!obj(archive)||archive.schemaVersion!==1||!obj(archive.weeks)||!Object.hasOwn(archive.weeks,archiveKey))return {reason:'NFL_PREVIOUS_WEEK_NOT_RETAINED'};
 const completed=archive.weeks[archiveKey];
 // Compare the cutoff against at least one upcoming exact event before loading history.
 const pre=mapped.find(e=>e.state==='pre'&&e.completed!==true&&timestamp(e.kickoff)>now);
 if(!pre)return {reason:'NFL_NO_PREGAME_EVENTS'};
 const alignment=alignNflWeek(eventFor(pre,schedule),cut,schedule,completed,snapshotAt,calendar);
 if(alignment.status!=='ALIGNED_SUPPLIED_UNVERIFIED')return {reason:alignment.reason};
 return {schedule,calendar,manifest,completed,mapped,cut,eventWeek:week,archiveKey,alignment};
}
function eventFor(e,schedule){return {sport:'NFL',eventId:e.id,teams:e.teams.map(t=>t.abbreviation),startsAt:e.kickoff,observedAt:schedule.fetchedAt,source:'ESPN_RETAINED_SCOREBOARD'};}
function loadProfiles(root,evidence){
 // Same importer used by the site and retained audit. Filter raw rows BEFORE
 // importer eligibility and usage shares, rather than using future rows.
 const html=read(path.join(root,'index.html'),2_000_000),start=html.indexOf('function parseCsv(raw)'),end=html.indexOf('function setMode(v)',start);
 if(start<0||end<=start)throw Error('NFL_IMPORTER_BOUNDARIES_CHANGED');
 const ctx=vm.createContext({});vm.runInContext(html.slice(start,end),ctx,{filename:'index.html:historical-import',timeout:2000});
 const old=ctx.parseCsv(read(path.join(root,'data','nfl_history_2023_2025.csv'),10_000_000).replace(/^\uFEFF/,'')),current=ctx.parseCsv(read(path.join(root,'data','nfl_'+evidence.cut.season+'.csv'),5_000_000).replace(/^\uFEFF/,''));
 const header=Array.from(old[0]??[]);if(JSON.stringify(header)!==JSON.stringify(current[0]))throw Error('NFL_HISTORY_HEADER_MISMATCH');
 const idx=Object.fromEntries(header.map((k,i)=>[k,i])),required=['player_id','recent_team','opponent_team','season','week','season_type'];
 if(required.some(k=>!Object.hasOwn(idx,k)))throw Error('NFL_HISTORY_FIELDS_MISSING');
 const {cut,manifest}=evidence;
 const schedules=new Map();for(const g of manifest.ids.values()){schedules.set(g.week+'|'+g.home,g.away);schedules.set(g.week+'|'+g.away,g.home);}
 const rows=[],observed=new Map(),covered=new Set();let excludedFuture=0,excludedConflicting=0;
 for(const r of [...old.slice(1),...current.slice(1)]){
  if(r.length!==header.length||r[idx.season_type]!=='REG')continue;
  const season=Number(r[idx.season]),week=Number(r[idx.week]);
  if(!Number.isInteger(season)||!Number.isInteger(week)||week<1||week>18)continue;
  if(season>cut.season||(season===cut.season&&week>cut.week)){excludedFuture++;continue;}
  const team=canonical(r[idx.recent_team]),opp=canonical(r[idx.opponent_team]);
  if(season===cut.season&&schedules.get(week+'|'+team)!==opp){excludedConflicting++;continue;}
  const normalized=Array.from(r);normalized[idx.recent_team]=team;normalized[idx.opponent_team]=opp;
  const player=normalized[idx.player_id];if(!/^00-\d{7}$/.test(player))continue;
  const key=player+'|'+season+'|'+week,encoded=JSON.stringify(normalized);
  if(observed.has(key)){if(observed.get(key)!==encoded)throw Error('NFL_HISTORY_DUPLICATE_CONFLICT');continue;}
  observed.set(key,encoded);rows.push(normalized);
  if(season===cut.season&&week===cut.week)covered.add(team);
 }
 const expectedTeams=new Set([...manifest.ids.values()].filter(g=>g.week===cut.week).flatMap(g=>[g.home,g.away]));
 if(covered.size!==expectedTeams.size||[...expectedTeams].some(t=>!covered.has(t)))throw Error('NFL_HISTORY_CUTOFF_COVERAGE_INSUFFICIENT');
 const csv=[header,...rows].map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\n');
 const profiles=JSON.parse(JSON.stringify(ctx.convertCsvToProps(csv).imported));
 if(!profiles.length)throw Error('NFL_HISTORY_EMPTY');
 return {profiles,diagnostics:{source:'RETAINED_REPOSITORY_WEEKLY_STATS',cutoffTeams:covered.size,expectedCutoffTeams:expectedTeams.size,excludedFutureRows:excludedFuture,excludedConflictingRows:excludedConflicting,profiles:profiles.length,pointInTimeVerified:false}};
}
function researchPublishedNflMarkets(createBrain,input={},options={}){
 if(!keys(input,['snapshotAt','markets'])||!Array.isArray(input.markets)||!input.markets.length||input.markets.length>MAX_CANDIDATES)return fail('INVALID_NFL_MARKET_BATCH');
 if(input.markets.some(m=>!obj(m)||!word(m.id))||new Set(input.markets.map(m=>m.id)).size!==input.markets.length)return fail('INVALID_OR_DUPLICATE_MARKET_ID');
 const snapshotAt=input.snapshotAt??new Date().toISOString(),now=timestamp(snapshotAt);
 if(now===null)return fail('INVALID_SNAPSHOT_TIMESTAMP');
 const root=options.rootDir??ROOT,dir=options.liveDir??path.join(root,'data','live'),evidence=loadEvidence(dir,snapshotAt);
 if(evidence.reason)return fail(evidence.reason,{snapshotAt});
 const base={snapshotAt,nflThrough:evidence.cut,eventWeek:evidence.eventWeek,archiveKey:evidence.archiveKey,scheduleAlignment:evidence.alignment};
 const rows=[],entries=[];
 for(const m of input.markets){
  const decline=reason=>rows.push({id:m.id,status:'WITHHELD',reason,researchIndex:null,...disabled});
  if(!keys(m,['id','eventId','playerKey','stat','line','team','opponent','observedAt','source'])||!word(m.eventId)||!/^\d+$/.test(m.eventId)||!/^id:00-\d{7}$/.test(m.playerKey??'')||!word(m.stat)||!Number.isFinite(m.line)||m.line<0||!word(m.team)||!word(m.source)||(m.opponent!==undefined&&!word(m.opponent))){decline('INVALID_NFL_MARKET');continue;}
  const observed=timestamp(m.observedAt);if(observed===null||observed>now||now-observed>15*60000){decline('NFL_MARKET_TIMESTAMP_INVALID_OR_STALE');continue;}
  const e=evidence.mapped.find(e=>e.id===m.eventId);
  if(!e||e.state!=='pre'||e.completed===true||timestamp(e.kickoff)<=now){decline('NFL_PREGAME_EVENT_UNAVAILABLE');continue;}
  const event=eventFor(e,evidence.schedule),team=canonical(m.team),opp=event.teams.find(t=>t!==team);
  if(!event.teams.includes(team)||!opp||(m.opponent!==undefined&&canonical(m.opponent)!==opp)){decline('NFL_MARKET_TEAM_MISMATCH');continue;}
  const {id,...market}=m;
  entries.push({id,event,market:{...market,sport:'NFL',team,opponent:opp}});
  rows.push({id,status:'PENDING_HISTORY',researchIndex:null,...disabled});
 }
 if(!entries.length)return {...fail('NO_ELIGIBLE_NFL_MARKETS'),...base,rows};
 let loaded;
 try{loaded=loadProfiles(root,evidence);}catch(e){return {...fail('NFL_RETAINED_HISTORY_UNAVAILABLE'),...base,historyReason:String(e.message).startsWith('NFL_')?e.message:'NFL_HISTORY_READ_OR_IMPORT_FAILED',rows:rows.map(r=>r.status==='PENDING_HISTORY'?{...r,status:'WITHHELD',reason:'NFL_RETAINED_HISTORY_UNAVAILABLE'}:r)};}
 const brain=createBrain({NFL:{profiles:loaded.profiles}}),eligible=[];
 const availability=loadAvailability(options.availabilityDir??dir,snapshotAt);
 const weather=loadWeather(dir,snapshotAt,evidence);
 for(const entry of entries){
  const m=entry.market,r=rows.find(r=>r.id===entry.id),q=brain.search({sport:'NFL',query:m.playerKey,limit:100,nflThrough:evidence.cut});
  const p=q.players?.find(p=>p.playerKey===m.playerKey);
  if(!p||p.latestObservedWeek?.season!==evidence.cut.season||canonical(p.latestObservedTeam)!==m.team){r.status='WITHHELD';r.reason='NFL_HISTORICAL_PLAYER_TEAM_NOT_ALIGNED';continue;}
  const profile=loaded.profiles.find(x=>x.playerKey===m.playerKey&&x.stat===m.stat);
  r.scenarioWeather=assessWeather(weather,evidence.mapped.find(e=>e.id===entry.event.eventId),evidence.manifest.ids.get(entry.event.eventId),snapshotAt);
  r.scenarioAvailability=assessAvailability(availability,{...p,position:profile?.position},m.team);
  // A corroborated reported absence holds automatic pregame research. The
  // separate historical research route remains available. No forecast changes.
  if(r.scenarioAvailability.scenarioGate==='HOLD_REPORTED_UNAVAILABLE'){
   r.status='WITHHELD';r.reason='NFL_REPORTED_UNAVAILABLE_REVIEW';continue;
  }
  eligible.push(entry);
 }
 let result=null;
 if(eligible.length)result=brain.researchSlate({snapshotAt,nflThrough:evidence.cut,nflSchedule:evidence.schedule,nflCalendar:evidence.calendar,nflCompletedSchedule:evidence.completed,entries:eligible});
 for(const r of rows){
  if(r.status!=='PENDING_HISTORY')continue;
  const found=result?.rows.find(x=>x.id===r.id);
  if(found)Object.assign(r,found,disabled);else Object.assign(r,{status:'WITHHELD',reason:result?.reason??'NFL_RESEARCH_UNAVAILABLE'});
 }
 return {contract:CONTRACT,status:rows.some(r=>r.researchStatus&&r.researchStatus!=='UNAVAILABLE')?'NFL_RESEARCH_PREPARED_UNVERIFIED':'NO_NFL_RESEARCH_AVAILABLE',...base,history:loaded.diagnostics,weatherSnapshotStatus:weather.status,availabilityCoverage:{...availability.coverage,crosswalk:availability.crossStatus,injuries:availability.injuryStatus},rows,researches:result?.researches??[],...disabled};
}
module.exports={loadEvidence,loadProfiles,researchPublishedNflMarkets};
