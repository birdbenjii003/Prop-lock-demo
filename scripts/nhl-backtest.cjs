'use strict';
const {evaluate}=require('./nhl-range-calibration.cjs');
const {run,fields}=require('./nhl-research.cjs');
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function backtest(rows){
 const ordered=[...rows].sort((a,b)=>a.date.localeCompare(b.date)||a.gameId.localeCompare(b.gameId)||a.playerKey.localeCompare(b.playerKey));
 const results={},samples={};let skipped=0;
 for(const role of Object.keys(fields))for(const stat of fields[role])results[role+':'+stat]={cases:0,conflicts:0,rangeHits:0,rangeCases:0,methods:{}};
 function record(bucket,name,estimate,actual){
  if(!Number.isFinite(estimate))return;
  const b=bucket.methods[name]??={n:0,absoluteError:0};
  b.n++;b.absoluteError+=Math.abs(estimate-actual);
 }
 for(const target of ordered){
  const prior=ordered.filter(r=>r.date<target.date);
  // Use only prior known role, never the target box score's goalie assignment.
  const own=prior.filter(r=>r.playerKey===target.playerKey&&r.role===target.role);
  const goalieRole=target.role==='GOALIE'?own.at(-1)?.goalieRole:null;
  const history=own.filter(r=>target.role!=='GOALIE'||r.goalieRole===goalieRole);
  if(history.length<5||(target.role==='GOALIE'&&!['STARTER','RELIEVER'].includes(goalieRole))){skipped++;continue;}
  for(const stat of fields[target.role]){
   const baseline=mean(history.map(r=>r.stats[stat]));
   // Synthetic evaluation threshold, NOT an archived market line.
   const line=Math.floor(baseline)+.5;
   const q=run(prior,{playerKey:target.playerKey,role:target.role,stat,line,asOf:target.date,opponent:target.opp,goalieRole});
   if(!q.deepDive||q.projection_enabled!==false)throw Error('Unexpected research contract');
   const b=results[target.role+':'+stat],actual=target.stats[stat];b.cases++;
   if(q.flags.length)b.conflicts++;
   const range=q.deepDive.range;if(range){b.rangeCases++;if(actual>=range.low&&actual<=range.high)b.rangeHits++;}
   const d=q.deepDive.all.average,s=q.scenarios.references?.find(r=>r.label==='Observed average ice time')?.estimate,t=q.traitMatch.status==='DESCRIPTIVE_PEER_MATCH'?q.traitMatch.sample.average:null;
   record(b,'baseline',baseline,actual);record(b,'deepDive',d,actual);record(b,'scenarios',s,actual);record(b,'traitMatch',t,actual);
   const key=target.role+':'+stat;
   const sample={date:target.date,gameId:target.gameId,playerKey:target.playerKey,actual};
   (samples[key]??={baseline:[],combined:[]}).baseline.push({...sample,estimate:baseline});
   if([d,s,t].every(Number.isFinite)&&!q.flags.length)samples[key].combined.push({...sample,estimate:mean([d,s,t])});
   // Same-case baseline comparison; experimental equal weights, not production forecasts.
   if([d,s,t].every(Number.isFinite)){record(b,'combinedExperiment',mean([d,s,t]),actual);record(b,'combinedMatchedBaseline',baseline,actual);}
  }
 }
 for(const b of Object.values(results))for(const m of Object.values(b.methods))m.mae=m.absoluteError/m.n;
 const intervalEvaluation=Object.fromEntries(Object.keys(results).map(key=>[key,{baseline:evaluate(samples[key]?.baseline??[]),combinedNoConflict:evaluate(samples[key]?.combined??[])}]));
 return {status:'DESCRIPTIVE_BACKTEST_ONLY',results,intervalEvaluation,skipped,marketLinesVerified:false,calibrated:false,limitations:['Observed appearances only; opponent identity is retrospective schedule proxy.','Historical sample is not a complete season.','Equal-weight combined experiment is not a calibrated model.']};
}
module.exports={backtest};
