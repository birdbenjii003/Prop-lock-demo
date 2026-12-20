'use strict';
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const safe={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,adjustedRange:null};
const fail=reason=>({status:'UNAVAILABLE',reason,...safe});
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const observed=(r,k)=>Object.hasOwn(r.stats,k)&&Number.isFinite(r.stats[k]);
const volumeFor=stat=>{
 if(['Passing Yards','Passing TDs','Interceptions','Completions','Passing Attempts'].includes(stat))return ['Passing Attempts'];
 if(['Rushing Yards','Rushing TDs','Longest Rush','Carries'].includes(stat))return ['Carries'];
 if(['Receiving Yards','Receiving TDs','Longest Reception','Receptions'].includes(stat))return ['Receptions'];
 if(stat==='Rushing + Receiving Yards')return ['Carries','Receptions'];
 if(['Field Goals Made','Field Goal Attempts','Longest Field Goal'].includes(stat))return ['Field Goal Attempts'];
 if(['Extra Points Made','Extra Point Attempts'].includes(stat))return ['Extra Point Attempts'];
 if(['Punts','Punt Yards','Punt Touchbacks','Punts Inside 20','Longest Punt'].includes(stat))return ['Punts'];
 if(['Kick Returns','Kick Return Yards','Longest Kick Return','Kick Return TDs'].includes(stat))return ['Kick Returns'];
 if(['Punt Returns','Punt Return Yards','Longest Punt Return','Punt Return TDs'].includes(stat))return ['Punt Returns'];
 return [];
};
function summary(rows,stat,line){
 const records=rows.filter(r=>observed(r,stat)),v=records.map(r=>r.stats[stat]),n=v.length,ready=n>=5,sorted=[...v].sort((a,b)=>a-b);
 const above=v.filter(x=>x>line).length,below=v.filter(x=>x<line).length,push=n-above-below,avg=ready?mean(v):null;
 return {status:ready?'OBSERVED_HISTORY':'INSUFFICIENT_STAT_SAMPLE',boxAppearances:rows.length,games:n,missingStatRows:rows.length-n,average:avg,median:ready?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null,min:ready?sorted[0]:null,max:ready?sorted.at(-1):null,standardDeviation:ready?Math.sqrt(mean(v.map(x=>(x-avg)**2))):null,lineComparison:ready?{above,below,push,aboveFrequency:above/n,belowFrequency:below/n,pushFrequency:push/n,meanMargin:avg-line}:null,observedValues:records.map(r=>({gameId:r.gameId,date:r.date,team:r.team,opponent:r.opponent,value:r.stats[stat]}))};
}
function volumeValue(r,keys){return keys.length&&keys.every(k=>observed(r,k)&&r.stats[k]>=0)?keys.reduce((s,k)=>s+r.stats[k],0):null;}
function volume(rows,stat,keys,minGames=5){
 const pairs=rows.filter(r=>observed(r,stat)&&volumeValue(r,keys)!==null).map(r=>({v:volumeValue(r,keys),x:r.stats[stat]})),n=pairs.length;
 const total=pairs.reduce((s,r)=>s+r.v,0),usable=n>=minGames;
 // Longest gain is not additive across opportunities, and receptions are a result, not targets.
 const efficiencyValid=!keys.includes(stat)&&!stat.startsWith('Longest')&&!['Punt Touchbacks','Punts Inside 20'].includes(stat);
 return {status:keys.length===0?'OPPORTUNITY_UNAVAILABLE':usable?'OBSERVED_VOLUME':'INSUFFICIENT_PAIRED_VOLUME',games:n,boxAppearances:rows.length,average:usable?total/n:null,weightedProductionPerObservedUnit:usable&&total>0&&efficiencyValid?pairs.reduce((s,r)=>s+r.x,0)/total:null};
}
function createDeepDive(rows){
 if(!Array.isArray(rows))return {run:()=>fail('HISTORY_INVALID')};
 const groups=new Map(),seen=new Set();
 for(const r of rows){
  if(!r||r.sport!=='NCAAF'||r.provider!=='ESPN'||!id(r.playerId)||r.playerKey!=='ncaaf:espn:'+r.playerId||!id(r.gameId)||!day(r.date)||!id(r.team)||!id(r.opponent)||r.team===r.opponent||r.completed!==true||!r.stats||typeof r.stats!=='object'||Array.isArray(r.stats)||!Object.keys(r.stats).length||Object.entries(r.stats).some(([k,v])=>!STATS.includes(k)||!Number.isFinite(v)||Math.abs(v)>2000))return {run:()=>fail('HISTORY_INVALID')};
  const k=r.playerKey+':'+r.gameId;if(seen.has(k))return {run:()=>fail('DUPLICATE_APPEARANCE')};seen.add(k);const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);
 }
 for(const a of groups.values())a.sort(order);
 function run(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))return fail('INVALID_INPUT');
  const {playerKey,stat,line,asOf,opponent=null}=input;
  if(typeof playerKey!=='string'||!/^ncaaf:espn:[1-9]\d*$/.test(playerKey)||!STATS.includes(stat)||!Number.isFinite(line)||!day(asOf)||opponent!==null&&!id(opponent))return fail('INVALID_INPUT');
  const all=(groups.get(playerKey)??[]).filter(r=>r.date<asOf);if(!all.length)return fail('PLAYER_HISTORY_UNAVAILABLE');
  const last=all.at(-1);if(new Set(all.filter(r=>r.date===last.date).map(r=>r.team)).size!==1)return fail('LATEST_TEAM_AMBIGUOUS');if(opponent===last.team)return fail('OPPONENT_EQUALS_LAST_TEAM');
  let i=all.length-1;while(i>0&&all[i-1].team===last.team)i--;const current=all.slice(i),recent=current.slice(-5),prev=current.slice(-10,-5),recent10=current.slice(-10),h2h=opponent===null?null:current.filter(r=>r.opponent===opponent),keys=volumeFor(stat);
  const sample=a=>summary(a,stat,line),v=a=>volume(a,stat,keys);
  const currentTeam=sample(current),allHistory=sample(all),recent5=sample(recent),previous5=sample(prev),last10=sample(recent10),headToHead=h2h===null?null:sample(h2h);
  const latest3=volume(current.slice(-3),stat,keys,3),prior3=volume(current.slice(-6,-3),stat,keys,3),recentVolume=v(recent),historicalVolume=v(current);
  const comparable=recentVolume.average!==null?sample(current.filter(r=>volumeValue(r,keys)!==null&&Math.abs(volumeValue(r,keys)-recentVolume.average)<=Math.max(1,recentVolume.average*.2))):null;
  const references=[['currentTeam',currentTeam],['allHistory',allHistory],['recent5',recent5],['recent10',last10],['headToHead',headToHead],['comparableVolume',comparable]].filter(([,x])=>x?.average!==null&&x?.average!==undefined).map(([id,x])=>({id,value:x.average,games:x.games,side:x.average>line?'ABOVE':x.average<line?'BELOW':'AT_LINE',kind:'OBSERVED_HISTORICAL_REFERENCE'}));
  const conflicts=[];for(let a=0;a<references.length;a++)for(let b=a+1;b<references.length;b++)if([references[a].side,references[b].side].includes('ABOVE')&&[references[a].side,references[b].side].includes('BELOW'))conflicts.push({references:[references[a].id,references[b].id],difference:Math.abs(references[a].value-references[b].value)});
  const sorted=recent10.filter(r=>observed(r,stat)).map(r=>r.stats[stat]).sort((a,b)=>a-b);
  return {...safe,status:currentTeam.games>=5?'DESCRIPTIVE_HISTORY':'INSUFFICIENT_CURRENT_TEAM_STAT_HISTORY',sport:'NCAAF',playerKey,stat,line,asOf,opponent,historicalTeam:last.team,teamBoundaryDetected:current.length!==all.length,allHistory,currentTeam,recent5,previous5,recent10:last10,headToHead,comparableVolume:comparable,
   usage:{observedUnits:keys,kind:keys.includes('Receptions')?'RECEPTIONS_ARE_COMPLETED_OPPORTUNITIES_NOT_TARGETS':keys.length?'OBSERVED_BOX_SCORE_VOLUME_NOT_SNAP_SHARE':'NO_VERIFIED_OPPORTUNITY_DENOMINATOR',currentTeam:historicalVolume,recent5:recentVolume,headToHead:h2h===null?null:v(h2h),recent3:latest3,previous3:prior3,threeGameVolumeChange:latest3.average!==null&&prior3.average!==null?{difference:latest3.average-prior3.average,kind:'SMALL_SAMPLE_DESCRIPTIVE_CHANGE'}:null,snaps:null,targets:null,teamUsageShare:null,opportunityQuality:null,verifiedRole:false},
   venue:{home:sample(current.filter(r=>r.venueSide==='home'&&r.neutralSite===false)),away:sample(current.filter(r=>r.venueSide==='away'&&r.neutralSite===false)),neutral:sample(current.filter(r=>r.neutralSite===true)),unknownVenue:sample(current.filter(r=>r.neutralSite!==true&&(r.neutralSite!==false||!['home','away'].includes(r.venueSide))))},references,conflicts,referenceSpan:references.length?{low:Math.min(...references.map(r=>r.value)),high:Math.max(...references.map(r=>r.value)),kind:'OBSERVED_REFERENCE_SPAN_NOT_PREDICTION'}:null,observedRange:sorted.length>=8?{low:sorted[Math.floor((sorted.length-1)*.1)],high:sorted[Math.ceil((sorted.length-1)*.9)],kind:'OBSERVED_RANGE_NOT_PREDICTION'}:null,limitations:['Box score appearances are not complete participation logs; absent fields are not zero.','Historical team is not a verified current roster.','Usage volume is an observed proxy; targets, snaps, and play-level quality unavailable.','Historical frequencies are not forecast probabilities.']};
 }
 return {run};
}
module.exports={createDeepDive,summary,volume,volumeFor};
