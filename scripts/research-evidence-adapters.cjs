'use strict';
const {report}=require('./research-evidence-core');
function nba(r){
 if(!r||r.status==='UNAVAILABLE'||!Array.isArray(r.references)||!Array.isArray(r.ranges))return report();
 // A reported absence is an availability gate, never a numerical estimate.
 const result=report({sport:'NBA',playerKey:r.playerKey,stat:r.stat,line:r.line,references:r.references.filter(x=>!(r.status==='REPORTED_PLAYER_OUT'&&x.method==='Scenarios')).map(x=>({...x,kind:x.method==='Scenarios'?'CONDITIONAL':'HISTORICAL'})),ranges:r.ranges.filter(x=>!(r.status==='REPORTED_PLAYER_OUT'&&x.source==='Hypothetical minutes assumptions')).map(x=>({...x,kind:x.source==='Hypothetical minutes assumptions'?'CONDITIONAL':x.source==='Historical baseline interval'?'HISTORICAL_INTERVAL':'OBSERVED'})),missing:r.missing,flags:r.flags});
 return result.status==='UNAVAILABLE'?result:{...result,status:r.status==='REPORTED_PLAYER_OUT'?'REPORTED_PLAYER_OUT':result.status,sourceStatus:r.status,opponent:r.opponent??null};
}
function nfl(context,evidence){
 if(context?.status!=='DESCRIPTIVE_RESEARCH'||evidence?.status==='UNAVAILABLE'||!Array.isArray(evidence?.historical)||!Array.isArray(evidence?.conditional))return report();
 const ranges=[];
 if(evidence.observedBand)ranges.push({...evidence.observedBand,source:'Observed historical percentiles',kind:'OBSERVED'});
 if(evidence.conditionalRange)ranges.push({...evidence.conditionalRange,source:'Conditional assumptions',kind:'CONDITIONAL'});
 return report({sport:'NFL',playerKey:context.playerKey,stat:context.stat,line:context.line,references:[...evidence.historical.filter(x=>x.method!=='Trait Match'||context.contextAligned===true).map(x=>({...x,kind:'HISTORICAL'})),...evidence.conditional.map(x=>({...x,kind:'CONDITIONAL'}))],ranges,missing:evidence.gaps,flags:evidence.conflicts});
}
module.exports={nba,nfl};
