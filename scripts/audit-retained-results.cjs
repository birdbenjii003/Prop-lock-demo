'use strict';
// Historical stat-resolution acceptance only. Do not simulate a pregame
// commitment or claim real market settlement from completed games.
const assert=require('node:assert/strict');
const {makeIndex,loadArchive,nativeGame,player,role}=require('./prop-lock-retained-results.cjs');
const {NBA_STATS}=require('./nba-history-foundation');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const {fields:mlb}=require('./mlb-research.cjs'),{fields:nhl}=require('./nhl-history-foundation.cjs');
function audit(sport,archive){
 const idx=makeIndex(sport,archive),rows=archive.data.rows;
 const categories=sport==='NFL'?Object.keys(rows[0]?.stats??{}).map(stat=>({stat,role:null})):['NBA','NCAAB'].includes(sport)?Object.keys(NBA_STATS).map(stat=>({stat,role:null})):sport==='NCAAF'?STATS.map(stat=>({stat,role:null})):Object.entries(sport==='MLB'?mlb:nhl).flatMap(([role,stats])=>stats.map(stat=>({role,stat})));
 assert(categories.length&&rows.length);
 const results=[];
 for(const category of categories){
  let examined=0,resolved=0,withheld=0,wrongIdentityRejected=0;const games=new Set(),reasons={};
  for(const r of rows){
   if(role(sport,r)!==category.role)continue;
   if(sport==='NCAAF'&&!Object.hasOwn(r.stats,category.stat))continue;
   if(examined>=500||games.size>=5)break;
   const q={...category,nativeGameId:nativeGame(sport,r),playerKey:player(sport,r),team:r.team,opponent:r.opp??r.opponent,date:r.date,season:r.season,week:r.week};
   examined++;
   const x=idx.resolve(q);
   if(x.status==='RETAINED_STAT_RESOLVED'){
    resolved++;games.add(q.nativeGameId);
    let expected;
    if(['NBA','NCAAB'].includes(sport))expected=NBA_STATS[category.stat](r);
    else if(sport==='NFL')expected=r.stats[category.stat].value;
    else if(sport==='MLB'&&category.stat==='hitsRunsRbi')expected=r.stats.hits+r.stats.runs+r.stats.rbi;
    else expected=r.stats[category.stat];
    assert.equal(x.value,expected,'Native value differs');
    assert.equal(idx.resolve({...q,opponent:'WRONG'}).status,'WITHHELD');wrongIdentityRejected++;
   }else{withheld++;reasons[x.reason]=(reasons[x.reason]??0)+1;}
  }
  results.push({...category,examined,resolved,distinctGames:games.size,withheld,wrongIdentityRejected,reasons,status:games.size>=5?'RETAINED_STAT_ADAPTER_MEASURED':games.size?'LIMITED_RETAINED_EVIDENCE':'WITHHELD_NO_RESOLVED_SAMPLE'});
 }
 assert(results.some(x=>x.resolved>0),'NO_RETAINED_STAT_EVIDENCE');
 return {sport,source:archive.source,observations:rows.length,results,marketLineVerified:false,settlementVerified:false,projection_enabled:false,calibrationVerified:false,sourceTimingVerified:false};
}
async function main(){
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const sport=process.argv[2],a=await loadArchive(sport);
 if(a.reason)throw Error(a.reason);
 for(const archive of Array.isArray(a)?a:[a])console.log('RETAINED_RESULT_AUDIT',JSON.stringify(audit(sport,archive)));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={audit};
