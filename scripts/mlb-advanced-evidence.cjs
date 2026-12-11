'use strict';
const {parse,starterHands}=require('./mlb-game-feed.cjs');
const {normalize}=require('./mlb-history-foundation.cjs');
const {reconcile,handRates}=require('./mlb-encounter-reconciliation.cjs');
function prepare(feed,g){
 const parsed=parse(feed,g),raw=feed.liveData.boxscore,box=normalize(raw,g);
 const key=(id,team)=>id+':'+team;
 const batters=new Set(box.rows.filter(r=>r.role==='BATTER').map(r=>key(r.playerId,r.team)));
 const pitchers=new Set(box.rows.filter(r=>r.role==='PITCHER').map(r=>key(r.playerId,r.team)));
 const encounters=parsed.encounters.filter(e=>batters.has(key(e.batterId,e.battingTeam))&&pitchers.has(key(e.pitcherId,e.pitchingTeam)));
 const evidence={...parsed,encounters,gameId:g.gameId,date:g.date,unmatched:parsed.encounters.length-encounters.length};
 evidence.reconciliation=reconcile(box.rows,encounters);
 const hands=starterHands(evidence,box.rows);
 const byId=new Map(hands.map(r=>[key(r.playerId,r.team),r.throwsHand]));
 return {raw,evidence,rows:box.rows.map(r=>r.pitchingRole==='STARTER'?{...r,throwsHand:byId.get(key(r.playerId,r.team))??null}:r)};
}
function advanced(rows,feeds,{playerKey,role,stat,asOf,opponent,pitchingRole}){
 const own=rows.filter(r=>r.playerKey===playerKey&&r.role===role&&r.date<asOf&&(!pitchingRole||r.pitchingRole===pitchingRole));
 const games=new Map(own.map(r=>[Number(r.gameId),r]));
 const eligible=feeds.filter(f=>games.has(f.gameId)&&f.date===games.get(f.gameId).date);
 if(new Set(eligible.map(f=>f.gameId)).size!==eligible.length)return {status:'UNAVAILABLE',reason:'DUPLICATE_FEED'};
 const plays=eligible.flatMap(f=>f.encounters.filter(e=>e.gameId===f.gameId&&e.date===f.date&&(role==='BATTER'?e.batterId===games.get(f.gameId).playerId&&String(e.battingTeam)===games.get(f.gameId).team:e.pitcherId===games.get(f.gameId).playerId&&String(e.pitchingTeam)===games.get(f.gameId).team)));
 const reconciled=role==='BATTER'?eligible.flatMap(f=>(f.reconciliation||[]).filter(r=>r.playerKey===playerKey&&r.gameId===String(f.gameId)&&r.team===games.get(f.gameId).team)):[];
 const rates=role==='BATTER'?handRates(own.filter(r=>eligible.some(f=>String(f.gameId)===r.gameId)),plays):null;
 const hits=new Set(['single','double','triple','home_run']);
 const group=a=>({completedEncounters:a.length,observedHitEvents:a.filter(e=>hits.has(e.eventType)).length,observedStrikeoutEvents:a.filter(e=>['strikeout','strikeout_double_play'].includes(e.eventType)).length});
 const matchups=Object.fromEntries(['L','R'].map(h=>[h,group(plays.filter(e=>(role==='BATTER'?e.pitchHand:e.batSide)===h))]));
 const opponentPlays=plays.filter(e=>String(role==='BATTER'?e.pitchingTeam:e.battingTeam)===opponent);
 const pitches=plays.flatMap(e=>e.pitches),types={};
 for(const p of pitches){if(!p.type)continue;const a=types[p.type]||{count:0,velocityCount:0,sum:0};a.count++;if(Number.isFinite(p.speed)){a.velocityCount++;a.sum+=p.speed;}types[p.type]=a;}
 const pitchProfile=Object.fromEntries(Object.entries(types).map(([k,a])=>[k,{count:a.count,velocityCount:a.velocityCount,meanVelocity:a.velocityCount>=10?a.sum/a.velocityCount:null}]));
 const weather=eligible.map(f=>({gameId:f.gameId,venueId:f.venueId,weather:f.weather,observedValue:stat==='hitsRunsRbi'?games.get(f.gameId).stats.hits+games.get(f.gameId).stats.runs+games.get(f.gameId).stats.rbi:games.get(f.gameId).stats[stat]}));
 return {status:eligible.length?'DESCRIPTIVE_FEED_EVIDENCE':'UNAVAILABLE',coverage:{games:eligible.length,observedGames:own.length,complete:false},deepDive:{handRates:rates,matchups,opponent:group(opponentPlays),completedEncounters:plays.length,reconciliation:{checkedGames:reconciled.length,reconciledGames:reconciled.filter(r=>r.status==='COUNTS_RECONCILED').length,withheldGames:reconciled.filter(r=>r.status!=='COUNTS_RECONCILED').length,rateEnabled:rates!==null&&Object.values(rates.splits).some(s=>s.status==='OBSERVED_RATE')}},scenarios:{historicalConditions:weather,adjustment:null},traitMatch:{pitchProfile,pitches:pitches.length,similarityEnabled:false},limitations:['Raw encounter counts are not official plate appearances. Batting averages are restricted to reconciled outcomes by recorded pitcher hand; no prop probability is inferred.','Pitch metadata belongs to the recorded play; mid-encounter substitutions can affect attribution.','Weather and venue observations are not causal adjustments.','Pitch profiles are descriptive, not validated comparable-player traits.']};
}
module.exports={prepare,advanced};
