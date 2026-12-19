'use strict';
const {NBA_STATS:STATS}=require('./nba-history-foundation');
const {profiles}=require('./ncaab-history-foundation.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const unavailable=reason=>({status:'UNAVAILABLE',reason,value:null,comparison:null,verifiedMarket:false,settlement:false,projection_enabled:false});
function createResultGrader(rows){
 if(!Array.isArray(rows)||rows.some(r=>!r||!iso(r.start)||r.minutes>90))return {grade:()=>unavailable('INVALID_HISTORY')};
 const p=profiles(rows);
 if(p.status!=='NORMALIZED_HISTORY')return {grade:()=>unavailable(p.reason??'EMPTY_HISTORY')};
 const index=new Map(rows.map(r=>[r.gameId+':'+r.playerKey,{...r}]));
 function grade(q={}){
  if(!q||q.sport!=='NCAAB'||typeof q.playerKey!=='string'||!/^ncaab:espn:[1-9]\d*$/.test(q.playerKey)||!id(q.gameId)||!id(q.team)||!id(q.opponent)||q.team===q.opponent||typeof q.stat!=='string'||!Object.hasOwn(STATS,q.stat)||!Number.isFinite(q.line)||q.line<0||q.line>1000||!Number.isInteger(q.line*2)||!iso(q.start)||!iso(q.recordedAt)||!['MANUAL_UNVERIFIED','SYNTHETIC_AUDIT'].includes(q.source))return unavailable('INVALID_INPUT');
  if(Date.parse(q.recordedAt)>=Date.parse(q.start))return unavailable('NOT_RECORDED_BEFORE_START');
  const row=index.get(q.gameId+':'+q.playerKey);
  if(!row)return unavailable('FINAL_APPEARANCE_UNAVAILABLE');
  if(row.team!==q.team||row.opponent!==q.opponent||row.start!==q.start)return unavailable('EVENT_CONTEXT_MISMATCH');
  const value=STATS[q.stat](row);
  if(!Number.isSafeInteger(value)||value<0)return unavailable('RESULT_INVALID');
  return {status:'OBSERVED_RESULT',source:q.source,playerKey:q.playerKey,gameId:q.gameId,team:q.team,opponent:q.opponent,stat:q.stat,line:q.line,value,comparison:value>q.line?'OVER':value<q.line?'UNDER':'PUSH',margin:value-q.line,recordedAt:q.recordedAt,verifiedMarket:false,verifiedCaptureTime:false,settlement:false,projection_enabled:false};
 }
 return {grade};
}
module.exports={createResultGrader};
