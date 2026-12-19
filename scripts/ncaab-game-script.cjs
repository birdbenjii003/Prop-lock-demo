'use strict';
const int=x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=300?x:typeof x==='string'&&/^\d{1,3}$/.test(x)&&Number(x)<=300?Number(x):null;
function finalMargin(competitors,team,periods){
 if(!Array.isArray(competitors)||competitors.length!==2||competitors.filter(x=>x.team?.id===team).length!==1)return null;
 const values=competitors.map(c=>{
  const score=int(c.score),parts=Array.isArray(c.linescores)?c.linescores.map(x=>int(x.displayValue)):null;
  if(score===null||!parts||parts.length!==periods||parts.some(x=>x===null)||parts.reduce((s,v)=>s+v,0)!==score)return null;
  return score;
 });
 if(values.some(x=>x===null)||values[0]===values[1])return null;
 return competitors[0].team.id===team?values[0]-values[1]:values[1]-values[0];
}
function historicalScript(rows,sample){
 const verified=rows.filter(r=>Number.isInteger(r.gamePeriods)&&r.gamePeriods>=2&&r.gamePeriods<=12);
 const margins=rows.filter(r=>Number.isInteger(r.finalMargin)&&r.finalMargin!==0&&Math.abs(r.finalMargin)<=300);
 const group=(rs,p)=>sample(rs.filter(p));
 return {kind:'HISTORICAL_FINAL_OUTCOME_NOT_PREGAME_FORECAST',knownPeriodGames:verified.length,knownMarginGames:margins.length,
 overtime:{regulation:group(verified,r=>r.gamePeriods===2),overtime:group(verified,r=>r.gamePeriods>2)},
 margin:{close:group(margins,r=>Math.abs(r.finalMargin)<=5),moderate:group(margins,r=>Math.abs(r.finalMargin)>=6&&Math.abs(r.finalMargin)<=14),lopsided:group(margins,r=>Math.abs(r.finalMargin)>=15),largeWin:group(margins,r=>r.finalMargin>=15),largeLoss:group(margins,r=>r.finalMargin<=-15),win:group(margins,r=>r.finalMargin>0),loss:group(margins,r=>r.finalMargin<0)},
 thresholds:{closeMax:5,lopsidedMin:15},automaticAdjustment:null,limitations:['Final margin does not establish when the game became close or lopsided.','Overtime and final margin are historical outcomes, not known future conditions.']};
}
module.exports={finalMargin,historicalScript};
