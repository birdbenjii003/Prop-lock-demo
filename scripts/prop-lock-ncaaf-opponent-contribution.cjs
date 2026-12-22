'use strict';
// Separate source-team context experiment, not a replacement for strict Trait Match.
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const {STATS}=require('./ncaaf-stat-foundation.cjs');
const {teamIndex}=require('./ncaaf-trait-match.cjs');
const {evidence}=require('./prop-lock-ncaaf-result-evidence.cjs');
const mean=x=>x.reduce((s,v)=>s+v,0)/x.length;
const clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,independentHoldout:false,strictTraitMatchChanged:false};
const metric={
 'Passing Yards':'Team net passing yards','Passing Attempts':'Team passing attempts','Completions':'Team completions',
 'Rushing Yards':'Team rushing yards','Carries':'Team rushing attempts',
 'Receiving Yards':'Team net passing yards','Receptions':'Team completions'
};
function relative(index,opp,stat,cutoff){
 const field=metric[stat],pairs=[];
 if(!field)return {status:'UNSUPPORTED_CONTEXT_METRIC',pairs:0,teams:0,delta:null};
 for(const game of index.get(opp)??[]){
  if(game.date>=cutoff||!Number.isFinite(game.sourceAllowed[field])||game.sourceAllowed[field]<0)continue;
  const prior=(index.get(game.opponent)??[]).filter(r=>r.date<game.date&&Number.isFinite(r.sourceProduced[field])&&r.sourceProduced[field]>=0).slice(-5);
  // College season is short: fixed three earlier team games as a development
  // hypothesis; keep five paired games, three unique opponents as evidence gate.
  if(prior.length<3)continue;
  const base=mean(prior.map(r=>r.sourceProduced[field]));
  if(base<=0)continue;
  pairs.push({team:game.opponent,game:game.gameId,delta:clamp((game.sourceAllowed[field]-base)/base,-.5,.5)});
 }
 const games=new Set(pairs.map(p=>p.game)).size,teams=new Set(pairs.map(p=>p.team)).size;
 return {status:games>=5&&teams>=3?'SOURCE_TEAM_CONTEXT_AVAILABLE':'INSUFFICIENT_TEAM_CONTEXT',pairs:games,teams,delta:games>=5&&teams>=3?mean(pairs.map(p=>p.delta)):null};
}
function adjustment(reference,c){
 if(!Number.isFinite(reference)||reference<0||c.status!=='SOURCE_TEAM_CONTEXT_AVAILABLE'||c.pairs<5||c.teams<3||!Number.isFinite(c.delta))return {eligible:false,value:reference};
 return {eligible:true,value:reference*(1+.25*clamp(c.delta,-.35,.35))};
}
const enough=a=>a.length>=100&&new Set(a.map(r=>r.game)).size>=30&&new Set(a.map(r=>r.playerKey)).size>=20;
function compare(a){
 const ready=a.filter(r=>r.context.eligible);
 const metrics=g=>({referenceMAE:mean(g.map(r=>Math.abs(r.actual-r.reference))),contextMAE:mean(g.map(r=>Math.abs(r.actual-r.context.value)))});
 return {cases:a.length,eligibleCases:ready.length,eligibleGames:new Set(ready.map(r=>r.game)).size,eligiblePlayers:new Set(ready.map(r=>r.playerKey)).size,paired:enough(ready)?metrics(ready):null,all:enough(a)?metrics(a):null};
}
function coverage(rows){
 const groups=new Map(),counts=new Map();
 for(const r of rows)for(const [stat,value] of Object.entries(r.stats)){
  const c=counts.get(stat)??{observed:0,explicitZero:0,participationSupported:0,unsupportedZero:0};c.observed++;c.explicitZero+=Number(value===0);
  const supported=Boolean(evidence(r,stat));c.participationSupported+=Number(supported);c.unsupportedZero+=Number(value===0&&!supported);counts.set(stat,c);
  if(supported){const k=JSON.stringify([stat,r.playerKey,r.team]),dates=groups.get(k)??new Set();dates.add(r.date);groups.set(k,dates);}
 }
 const histories=new Map();for(const [k,dates] of groups)if(dates.size>=6){const stat=JSON.parse(k)[0];histories.set(stat,(histories.get(stat)??0)+1);}
 return STATS.map(stat=>({stat,...(counts.get(stat)??{observed:0,explicitZero:0,participationSupported:0,unsupportedZero:0}),playerTeamHistoriesWithSix:histories.get(stat)??0}));
}
function audit(rows,games,teamEvidence){
 if(!(teamEvidence instanceof Map)||!games.length)throw Error('RETAINED_SOURCE_TEAM_EVIDENCE_REQUIRED');
 const cases=buildCases('NCAAF',{rows}),index=teamIndex(rows,games,teamEvidence),lookup=new Map(rows.map(r=>[JSON.stringify([r.playerKey,r.gameId]),r])),memo=new Map();
 const scored=cases.cases.map(r=>{
  const source=lookup.get(JSON.stringify([r.playerKey,r.game]));if(!source)throw Error('REPLAY_SOURCE_IDENTITY_MISSING');
  const k=JSON.stringify([source.opponent,r.stat,source.date]);
  if(!memo.has(k))memo.set(k,relative(index,source.opponent,r.stat,source.date));
  const reference=r.usage===null?r.baseline:(r.baseline+r.usage)/2;
  return {...r,reference,context:adjustment(reference,memo.get(k))};
 });
 const results=Object.keys(metric).map(stat=>{
  const a=scored.filter(r=>r.stat===stat),calibration=compare(a.filter(r=>r.phase==='CALIBRATION')),holdout=compare(a.filter(r=>r.phase==='HOLDOUT'));
  const better=m=>m&&m.contextMAE<m.referenceMAE;
  const supported=better(calibration.paired)&&better(calibration.all)&&better(holdout.paired)&&better(holdout.all);
  return {stat,metric:metric[stat],calibration,holdout,status:!calibration.paired||!holdout.paired?'INSUFFICIENT_PAIRED_EVIDENCE':supported?'DEVELOPMENT_CONTRIBUTION_OBSERVED':'DEVELOPMENT_CONTRIBUTION_NOT_DEMONSTRATED'};
 });
 const baselines=evaluate(cases.cases);
 return {contract:'prop-lock-ncaaf-opponent-development-v1',games:games.length,rows:rows.length,teamEvidenceGames:teamEvidence.size,split:cases.split,results,coverage:coverage(rows),baselineMeasured:baselines.filter(r=>r.metrics).length,baselineScopes:cases.scopes.length,...flags,limitations:['Only source-reported team yardage, attempt and completion context. Not player assignments or strict Trait Match.','Three strictly earlier team games per pair; five paired games and three opponents; no current-day results.','Same-cohort retrospective comparison; fixed adjustment capped at 8.75%; no production weights changed.','Participation-supported coverage diagnostic is conditional on observed actions, not absence or pregame role verification.']};
}
if(require.main===module){try{globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};const c=require('./ncaaf-history-expansion.cjs').loadNormalized();const e=require('./ncaaf-trait-match-audit.cjs').loadSource(c);if(c.games.length<384)throw Error('EXPANDED_RETAINED_CACHE_REQUIRED');console.log('NCAAF_OPPONENT_DEVELOPMENT',JSON.stringify(audit(c.rows,c.games,e)));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={relative,adjustment,compare,coverage,audit};
