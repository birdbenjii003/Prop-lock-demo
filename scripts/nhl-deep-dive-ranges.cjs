'use strict';
const {evaluate}=require('./nhl-range-calibration.cjs');
// Compare fixed, predeclared scales on the same chronological cases.
// The previously examined sample is exploratory, not independent validation.
function bounds(estimate,radius,scale=1){
 if(![estimate,radius,scale].every(Number.isFinite)||estimate<0||radius<0||scale<=0)throw Error('Invalid interval parameters');
 return {low:Math.max(0,Math.floor(estimate-radius*scale)),high:Math.ceil(estimate+radius*scale)};
}
function relation(range,line){
 if(!range||!Number.isFinite(line)||line<0)return null;
 return range.low>line?'ENTIRELY_ABOVE':range.high<line?'ENTIRELY_BELOW':'TOUCHES_OR_CROSSES';
}
function scaleFor(c){return Math.max(1,c.sd)*(c.depth<10?1.25:1)*(c.conflict?1.25:1);}
function compareRanges(cases){
 // Existing evaluator supplies identical chronological depth gates and split.
 const gate=evaluate(cases);
 const base={status:gate.status,cutoff:gate.cutoff,calibration:gate.calibration,holdout:gate.holdout,targetCoverage:.8,productionEnabled:false,independentValidation:false,marketLinesVerified:false};
 if(gate.radius===null)return {...base,methods:null};
 if(cases.some(c=>!Number.isFinite(c.sd)||c.sd<0||!Number.isInteger(c.depth)||c.depth<5||typeof c.conflict!=='boolean'||!Number.isFinite(c.line)||c.line<0))throw Error('Invalid range context');
 const fit=cases.filter(c=>c.date<gate.cutoff),test=cases.filter(c=>c.date>=gate.cutoff);
 const methods={};
 for(const [name,scale] of [['fixed',()=>1],['volatility',c=>Math.max(1,c.sd)],['volatilityAndUncertainty',scaleFor]]){
  const residuals=fit.map(c=>Math.abs(c.actual-c.estimate)/scale(c)).sort((a,b)=>a-b);
  const radius=residuals[Math.ceil((residuals.length+1)*.8)-1];
  const groups={all:{n:0,hits:0,width:0},conflict:{n:0,hits:0,width:0},noConflict:{n:0,hits:0,width:0},limitedDepth:{n:0,hits:0,width:0},deeperHistory:{n:0,hits:0,width:0}};
  const lineRelations={ENTIRELY_ABOVE:0,ENTIRELY_BELOW:0,TOUCHES_OR_CROSSES:0};
  for(const c of test){
   const r=bounds(c.estimate,radius,scale(c)),hit=Number(c.actual>=r.low&&c.actual<=r.high);
   lineRelations[relation(r,c.line)]++;
   for(const key of ['all',c.conflict?'conflict':'noConflict',c.depth<10?'limitedDepth':'deeperHistory']){const g=groups[key];g.n++;g.hits+=hit;g.width+=r.high-r.low;}
  }
  for(const g of Object.values(groups)){g.coverage=g.n?g.hits/g.n:null;g.meanWidth=g.n?g.width/g.n:null;}
  methods[name]={radius,groups,lineRelations};
 }
 return {...base,status:'EXPLORATORY_RANGE_COMPARISON',methods,limitations:['Target coverage is not a guarantee.','Repeated players and games create dependence.','Synthetic lines are not verified market lines.','Uncertainty multipliers are provisional; no production selection.']};
}
module.exports={bounds,relation,scaleFor,compareRanges};
