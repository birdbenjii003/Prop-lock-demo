'use strict';
// Positive source-reported football actions corroborate participation; this
// does not establish snaps, starter status, or a sportsbook's grading rule.
const defensive=['Total Tackles','Solo Tackles','Sacks','Tackles for Loss','Passes Defended','QB Hurries','Defensive TDs'];
const interceptions=['Defensive Interceptions','Interception Yards','Interception TDs'];
const fumbles=['Fumbles','Fumbles Lost','Fumbles Recovered'];
const kicking=['Kicking Points','Longest Field Goal','Field Goals Made','Field Goal Attempts','Extra Points Made','Extra Point Attempts'];
const half=['Sacks','Tackles for Loss'];
const positive=(stats,keys)=>keys.filter(k=>validResultValue('NCAAF',k,stats[k])&&stats[k]>0);
function evidence(r,stat){
 const s=r?.stats;
 if(!s||r.completed!==true||!Object.hasOwn(s,stat))return null;
 const volume=require('./ncaaf-deep-dive.cjs').volumeFor(stat);
 // Do not drop the existing bounded opportunity checks for ordinary stat families.
 if(volume.length&&volume.every(k=>Number.isSafeInteger(s[k])&&s[k]>=0)&&volume.some(k=>s[k]>0))return {kind:'POSITIVE_RECORDED_OPPORTUNITY',fields:positive(s,volume)};
 // For the formerly unsupported families, require the source's own category.
 // A zero defensive box line alone is not proof of participation.
 const categories=Array.isArray(r.categories)?r.categories:[];
 let witnesses=[],kind;
 if(defensive.includes(stat)&&categories.includes('defensive')){
  witnesses=positive(s,[...defensive,'Defensive Interceptions','Interception TDs']);kind='POSITIVE_DEFENSIVE_ACTION';
 }else if(interceptions.includes(stat)&&categories.includes('interceptions')){
  witnesses=positive(s,['Defensive Interceptions','Interception TDs']);kind='POSITIVE_INTERCEPTION_ACTION';
 }else if(fumbles.includes(stat)&&categories.includes('fumbles')){
  witnesses=positive(s,[...fumbles,'Passing Attempts','Carries','Receptions','Kick Returns','Punt Returns']);kind='POSITIVE_BALL_HANDLING_OR_FUMBLE_ACTION';
 }else if(stat==='Kicking Points'&&categories.includes('kicking')){
  witnesses=positive(s,['Field Goal Attempts','Extra Point Attempts','Field Goals Made','Extra Points Made','Kicking Points']);kind='POSITIVE_KICKING_ACTION';
 }
 return witnesses.length?{kind,fields:witnesses}:null;
}
function validResultValue(sport,stat,value){
 if(!Number.isFinite(value)||Math.abs(value)>5000)return false;
 return Number.isSafeInteger(value)||(sport==='NCAAF'&&half.includes(stat)&&value>=0&&Number.isSafeInteger(value*2));
}
module.exports={evidence,validResultValue};
