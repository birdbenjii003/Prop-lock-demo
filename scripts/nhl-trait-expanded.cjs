'use strict';
const {similarOpponents}=require('./nhl-trait-similar-opponents.cjs');
const {competitionAdjusted}=require('./nhl-trait-competition-adjusted.cjs');
const {calendarTraits}=require('./nhl-trait-calendar.cjs');
const {environmentalTraits}=require('./nhl-trait-environment.cjs');
const {discoverPatterns}=require('./nhl-trait-pattern-discovery.cjs');
const {combinedTraits}=require('./nhl-trait-combined.cjs');
const {resistance}=require('./nhl-trait-resistance.cjs');
const {lifecycle}=require('./nhl-trait-lifecycle.cjs');
const {reliability}=require('./nhl-trait-reliability.cjs');
function expand(t,own,rows,opts){
 return Object.assign(t,{
 similarOpponents:similarOpponents(own,rows,opts),
 competitionAdjusted:competitionAdjusted(rows,opts),
 calendarTraits:calendarTraits(own,rows,opts),
 environmentalTraits:environmentalTraits(own,rows,opts),
 combinedTraits:combinedTraits(own,rows,opts),
 resistance:resistance(own,rows,opts),
 lifecycle:lifecycle(own,rows,opts)
 },{});
}
function complete(t,own,rows,opts){
 expand(t,own,rows,opts);
 t.patternDiscovery=discoverPatterns(t,opts);
 t.reliability=reliability(t);
 return t;
}
module.exports={complete};
