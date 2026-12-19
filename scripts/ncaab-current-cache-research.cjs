'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {normalize,profiles}=require('./ncaab-history-foundation.cjs');
const {reconcile}=require('./ncaab-team-reconciliation.cjs');
const {createResearch}=require('./ncaab-research.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const eastern=ms=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const seasonOf=date=>Number(date.slice(0,4))+(Number(date.slice(5,7))>=8?1:0);
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
function replay(raw,{gameId,season,now}){
 const h=raw?.header,c=Array.isArray(h?.competitions)&&h.competitions.length===1?h.competitions[0]:null;
 const start=Date.parse(c?.date),sides=c?.competitors,home=Array.isArray(sides)?sides.filter(x=>x.homeAway==='home'):[],away=Array.isArray(sides)?sides.filter(x=>x.homeAway==='away'):[];
 if(!id(gameId)||h?.id!==gameId||c?.id!==gameId||!Number.isFinite(start)||start>=now||seasonOf(eastern(start))!==season||sides?.length!==2||home.length!==1||away.length!==1||!id(home[0].team?.id)||!id(away[0].team?.id)||home[0].team.id===away[0].team.id||c.status?.type?.name!=='STATUS_FINAL'||c.status.type.completed!==true)return {status:'CACHE_IDENTITY_UNVERIFIED',rows:[]};
 // Existing collector only saves accepted final summaries. Original team schedule is not retained.
 // Recheck final summary identity against filename and season, but do not claim schedule independently reverified or infer neutral venue.
 const game={id:gameId,date:eastern(start),start:new Date(start).toISOString(),home:home[0].team.id,away:away[0].team.id,status:'FINAL',neutralSite:null};
 const q=normalize(raw,game,{now});
 if(q.status!=='NORMALIZED_BOX_SCORE')return {status:q.reason??q.status,rows:[]};
 return {status:'CACHED_FINAL_SUMMARY_REPLAYED',game,rows:q.rows,teamEvidence:{...reconcile(raw,q.rows),date:game.date}};
}
function loadCache({dir='.ncaab-current-cache',season,now=Date.now()}={}){
 assert.ok(Number.isInteger(season)&&season>=2000&&season<=2100);
 assert.ok(fs.existsSync(dir),'CURRENT_SEASON_CACHE_MISSING');
 const files=fs.readdirSync(dir).filter(x=>new RegExp('^game-'+season+'-[1-9]\\d*\\.json$').test(x)).sort(),rows=[],games=[],teamEvidence=new Map(),withheld=[];
 for(const f of files){
  const gameId=f.slice(('game-'+season+'-').length,-5);
  try{
   const q=replay(JSON.parse(fs.readFileSync(path.join(dir,f),'utf8')),{gameId,season,now});
   if(q.status!=='CACHED_FINAL_SUMMARY_REPLAYED'){withheld.push({gameId,reason:q.status});continue;}
   rows.push(...q.rows);games.push(q.game);teamEvidence.set(gameId,q.teamEvidence);
  }catch(e){withheld.push({gameId,reason:String(e.message).slice(0,120)});}
 }
 const checked=profiles(rows);assert.equal(checked.status,'NORMALIZED_HISTORY');
 return {rows,games,teamEvidence,withheld,files:files.length,season,requests:0,independentScheduleRecheck:false};
}
function createCachedResearch(cache,{liveEvidence}={}){
 return createResearch(cache.rows,{teamEvidence:cache.teamEvidence,liveEvidence});
}
function latestEligible(rows){
 const grouped=new Map();for(const r of rows){const a=grouped.get(r.playerKey)??[];a.push(r);grouped.set(r.playerKey,a);}
 const targets=[];
 for(const a of grouped.values()){
  a.sort(order);const target=a.at(-1),prior=a.filter(r=>r.date<target.date);let n=0;
  for(let i=prior.length-1;i>=0&&prior[i].team===target.team;i--)n++;
  if(n>=5)targets.push({target,prior});
 }
 return targets.sort((a,b)=>a.target.playerKey.localeCompare(b.target.playerKey));
}
function audit(cache){
 const {rows,games,teamEvidence}=cache;
 const recent=new Set([...games].sort((a,b)=>b.start.localeCompare(a.start)||b.id.localeCompare(a.id)).slice(0,20).map(g=>g.id));
 const baselineRows=rows.filter(r=>recent.has(r.gameId)),base=createResearch(baselineRows,{teamEvidence}),full=createCachedResearch(cache),targets=latestEligible(rows);
 const stats={};
 for(const [stat,read] of Object.entries(NBA_STATS)){
  const blank=()=>({reports:0,ownHistoryReady:0,sourceOpponentReady:0,comparablePeerReady:0,allThreeEvidenceReady:0,headToHeadReady:0});
  const b=blank(),f=blank();
  for(const {target,prior} of targets){
   const line=Math.floor(prior.reduce((s,r)=>s+read(r),0)/prior.length)+.5,input={playerKey:target.playerKey,stat,line,asOf:target.date,opponent:target.opponent};
   for(const [engine,out,requireReady] of [[base,b,false],[full,f,true]]){
    const q=engine.run(input);out.reports++;
    assert.equal(q.projection_enabled,false);
    if(!q.deepDive||q.deepDive.historicalTeam!==target.team){assert.ok(!requireReady,'Expected full cache current team');continue;}
    const d=q.deepDive,t=q.traitMatch,source=t.opponentGameContext?.sourceTeamContext?.all,own=d.currentTeam.games>=5,opp=source?.games>=5,peer=t.status==='DESCRIPTIVE_TRAIT_MATCH';
    if(requireReady)assert.ok(own);
    if(!peer)assert.equal(t.peerSample.average,null);
    if(source?.games<5)assert.equal(source.allowed,null);
    out.ownHistoryReady+=Number(own);out.sourceOpponentReady+=Number(own&&opp);out.comparablePeerReady+=Number(own&&peer);out.allThreeEvidenceReady+=Number(own&&opp&&peer);out.headToHeadReady+=Number(own&&d.headToHead?.games>=5);
   }
  }
  stats[stat]={recent20:b,cumulative:f};
 }
 return {status:'CURRENT_SEASON_CUMULATIVE_RESEARCH_AUDITED',games:games.length,teams:new Set(rows.map(r=>r.team)).size,appearances:rows.length,players:new Set(rows.map(r=>r.playerKey)).size,comparisonGames:recent.size,heldOutPlayers:targets.length,reportsPerArm:targets.length*11,stats,requests:0,productionEnabled:false,calibrationVerified:false,independentScheduleRecheck:false,limitations:['Cache replay uses previously accepted final summaries; original schedules are not retained. Neutral venue is withheld.','Recent 20 games is an artificial equal-target comparison, not the previous actual slate.','All reports use date-exclusive history and synthetic comparison lines. Sample coverage and peer selection are not independent forecasts.']};
}
if(require.main===module){try{const today=eastern(Date.now()),cache=loadCache({season:seasonOf(today)});const result=audit(cache);assert.ok(result.heldOutPlayers>0);console.log('NCAAB_CUMULATIVE_CACHE_AUDIT',JSON.stringify({...result,files:cache.files,withheld:cache.withheld}));}catch(e){console.error(e);process.exitCode=1;}}
module.exports={replay,loadCache,createCachedResearch,latestEligible,audit};
