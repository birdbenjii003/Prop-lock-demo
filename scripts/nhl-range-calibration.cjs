'use strict';
// Fixed 80% target; empirical evaluation only, not a guarantee under dependence.
function evaluate(cases){
 const invalid=cases.some(c=>!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!c.gameId||!c.playerKey||!Number.isFinite(c.estimate)||c.estimate<0||!Number.isFinite(c.actual)||c.actual<0);
 if(invalid||new Set(cases.map(c=>JSON.stringify([c.gameId,c.playerKey]))).size!==cases.length)throw Error('Invalid calibration cases');
 const dates=[...new Set(cases.map(c=>c.date))].sort();
 const cutoff=dates[Math.floor(dates.length*.6)];
 const fit=cases.filter(c=>c.date<cutoff),test=cases.filter(c=>c.date>=cutoff);
 const depth=a=>({cases:a.length,games:new Set(a.map(c=>c.gameId)).size,players:new Set(a.map(c=>c.playerKey)).size,dates:new Set(a.map(c=>c.date)).size});
 const calibration=depth(fit),holdout=depth(test);
 const base={targetCoverage:.8,cutoff:cutoff??null,calibration,holdout,productionEnabled:false,coverage:null,radius:null};
 if([calibration,holdout].some(d=>d.cases<100||d.games<30||d.players<10||d.dates<15))return {...base,status:'INSUFFICIENT_EVIDENCE'};
 const errors=fit.map(c=>Math.abs(c.actual-c.estimate)).sort((a,b)=>a-b);
 const k=Math.ceil((errors.length+1)*.8);
 const radius=errors[k-1];
 let hits=0,width=0;
 for(const c of test){const low=Math.max(0,Math.floor(c.estimate-radius)),high=Math.ceil(c.estimate+radius);hits+=Number(c.actual>=low&&c.actual<=high);width+=high-low;}
 const coverage=hits/test.length;
 return {...base,status:coverage>=.8?'EMPIRICAL_COVERAGE_MET':'EMPIRICAL_COVERAGE_MISSED',radius,coverage,hits,meanWidth:width/test.length};
}
module.exports={evaluate};
