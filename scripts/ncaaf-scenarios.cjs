'use strict';
const {createDeepDive,summary,volume,volumeFor}=require('./ncaaf-deep-dive.cjs');
const safe={projection_enabled:false,overProbability:null,underProbability:null,predictiveRange:null,automaticAdjustment:null};
const fail=reason=>({status:'UNAVAILABLE',reason,...safe});
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const order=(a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId);
const own=(r,k)=>Object.hasOwn(r.stats,k)&&Number.isFinite(r.stats[k]);
const supported=(stat,keys)=>keys.length===1&&!stat.startsWith('Longest')&&!['Punt Touchbacks','Punts Inside 20'].includes(stat)||stat==='Rushing + Receiving Yards';
function context(input){
 if(input===undefined||input===null)return {status:'NO_MANUAL_CONTEXT',weather:null,availability:null,expectedGameScript:null,verified:false,automaticAdjustment:null};
 if(typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['temperatureF','windMph','venue','availability','expectedGameScript'].includes(k)))return null;
 const {temperatureF=null,windMph=null,venue=null,availability=null,expectedGameScript=null}=input;
 if(temperatureF!==null&&(!Number.isFinite(temperatureF)||temperatureF< -60||temperatureF>140)||windMph!==null&&(!Number.isFinite(windMph)||windMph<0||windMph>200)||venue!==null&&!['indoor','outdoor','unknown'].includes(venue)||availability!==null&&!['active','questionable','limited','out','unknown'].includes(availability)||expectedGameScript!==null&&!['close','leading','trailing','unknown'].includes(expectedGameScript))return null;
 return {status:'USER_SUPPLIED_UNVERIFIED_CONTEXT',weather:{temperatureF,windMph,venue},availability,expectedGameScript,verified:false,automaticAdjustment:null};
}
function custom(input,keys){
 if(input===undefined||input===null)return null;
 if(typeof input!=='object'||Array.isArray(input)||!keys.length||Object.keys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k)&&Number.isSafeInteger(input[k])&&input[k]>=0&&input[k]<=150))return false;
 return Object.fromEntries(keys.map(k=>[k,input[k]]));
}
function conditional(rows,stat,line,keys,manual){
 if(!supported(stat,keys))return {status:'NO_VERIFIED_SCALABLE_OPPORTUNITY',pairedGames:0,rates:null,references:[],range:null,automaticAdjustment:null};
 const pairs=rows.filter(r=>own(r,stat)&&keys.every(k=>own(r,k)&&r.stats[k]>=0)&& (keys.length===1||['Rushing Yards','Receiving Yards'].every(k=>own(r,k))));
 if(pairs.length<5)return {status:'INSUFFICIENT_PAIRED_VOLUME',pairedGames:pairs.length,rates:null,references:[],range:null,automaticAdjustment:null};
 const components=keys.length===2?['Rushing Yards','Receiving Yards']:[stat],rates={};
 for(let i=0;i<keys.length;i++){const k=keys[i],c=components[i],den=pairs.reduce((a,r)=>a+r.stats[k],0);if(den<=0||pairs.some(r=>r.stats[k]===0&&r.stats[c]!==0))return {status:'INVALID_OR_ZERO_VOLUME_DENOMINATOR',pairedGames:pairs.length,rates:null,references:[],range:null,automaticAdjustment:null};rates[k]=c===k?1:pairs.reduce((a,r)=>a+r.stats[c],0)/den;}
 const vector=r=>Object.fromEntries(keys.map(k=>[k,r.stats[k]])),total=r=>keys.reduce((a,k)=>a+r.stats[k],0),ordered=[...pairs].sort((a,b)=>total(a)-total(b)||order(a,b));
 const workloads=[['Observed lower workload',vector(ordered[0])],['Observed average workload',Object.fromEntries(keys.map(k=>[k,mean(pairs.map(r=>r.stats[k]))]))],['Observed upper workload',vector(ordered.at(-1))],...(manual?[['Custom workload',manual]]:[])];
 const references=workloads.map(([label,workload])=>{const estimate=keys.reduce((a,k)=>a+workload[k]*rates[k],0);return {label,workload,estimate,relation:estimate>line?'ABOVE':estimate<line?'BELOW':'EQUAL',kind:'HYPOTHETICAL_CONSTANT_HISTORICAL_EFFICIENCY'};});
 return {status:'CONDITIONAL_WORKLOAD_ONLY',pairedGames:pairs.length,rates,references,range:{low:Math.min(...references.map(r=>r.estimate)),high:Math.max(...references.map(r=>r.estimate)),kind:'HYPOTHETICAL_RANGE_NOT_FORECAST'},automaticAdjustment:null};
}
function historical(rows,stat,line,keys){
 const sample=a=>({production:summary(a,stat,line),usage:volume(a,stat,keys)});
 const known=rows.filter(r=>Number.isSafeInteger(r.finalMargin)&&r.finalMargin!==0&&Math.abs(r.finalMargin)<=200),groups={close:known.filter(r=>Math.abs(r.finalMargin)<=7),moderate:known.filter(r=>Math.abs(r.finalMargin)>=8&&Math.abs(r.finalMargin)<=20),lopsided:known.filter(r=>Math.abs(r.finalMargin)>=21),win:known.filter(r=>r.finalMargin>0),loss:known.filter(r=>r.finalMargin<0),largeWin:known.filter(r=>r.finalMargin>=21),largeLoss:known.filter(r=>r.finalMargin<=-21)};
 const timings={shortGap:[],weeklyGap:[],longGap:[]};for(let i=1;i<rows.length;i++){const d=(Date.parse(rows[i].date)-Date.parse(rows[i-1].date))/86400000;if(d>0)timings[d<6?'shortGap':d<=8?'weeklyGap':'longGap'].push(rows[i]);}
 return {kind:'OBSERVED_FINAL_OUTCOME_AND_APPEARANCE_TIMING_NOT_PREGAME_CONDITIONS',knownMarginGames:known.length,margin:Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,sample(a)])),appearanceGaps:Object.fromEntries(Object.entries(timings).map(([k,a])=>[k,sample(a)])),verifiedTeamRest:false,automaticAdjustment:null};
}
function createScenarios(rows){
 const deep=createDeepDive(rows),groups=new Map();
 if(Array.isArray(rows))for(const r of rows){if(!r||typeof r.playerKey!=='string')continue;const a=groups.get(r.playerKey)??[];a.push(r);groups.set(r.playerKey,a);}
 function run(input){
  const d=deep.run(input);if(!d.currentTeam)return fail(d.reason??d.status);
  const keys=volumeFor(d.stat),manual=custom(input.customWorkload,keys),manualContext=context(input.manualContext);if(manual===false||manual&&!supported(d.stat,keys))return fail('INVALID_CUSTOM_WORKLOAD');if(!manualContext)return fail('INVALID_MANUAL_CONTEXT');
  const all=groups.get(d.playerKey).filter(r=>r.date<d.asOf).sort(order);let i=all.length-1;while(i>0&&all[i-1].team===all.at(-1).team)i--;const current=all.slice(i),last=current.slice(-10);
  const workout=conditional(last,d.stat,d.line,keys,manual);
  return {...safe,status:workout.status,sport:'NCAAF',playerKey:d.playerKey,stat:d.stat,line:d.line,asOf:d.asOf,opponent:d.opponent,historicalTeam:d.historicalTeam,observedUnits:keys,workload:workout,historical:historical(current,d.stat,d.line,keys),opponentHistory:d.headToHead,venue:d.venue,manualContext,liveContext:{status:'LIVE_CONTEXT_UNAVAILABLE',weather:null,injuries:null,confirmedLineup:null,pace:null,verified:false,automaticAdjustment:null},
   limitations:['Workload estimates are arithmetic illustrations, not predicted workloads or outcomes.','Reception volume is completed catches, not targets.','Final score margins do not establish when the game became close or lopsided.','Appearance intervals are not verified team rest.','Weather, injury, expected game script and other manual context never automatically change estimates without validated evidence.']};
 }
 return {run};
}
module.exports={createScenarios,conditional,historical,supported};
